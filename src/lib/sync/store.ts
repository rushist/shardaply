import { createHash } from 'node:crypto';
import { SYNC_PAGE_SIZE, type JsonObject, type SyncOperation, type SyncRecord, type SyncRequest, type SyncResponse, type SyncResult, type SyncTable } from './protocol';
import { mergePaymentAppend, normalizeRecordData, recordWarning, sameRecordData, stableJson, SyncValidationError } from './records';
import { syncSchemaStatements } from './schema';
import { parseSyncRequest } from './validation';

export interface SyncSqlClient {
  query<Row = Record<string, unknown>>(sql: string, parameters?: unknown[]): Promise<{ rows: Row[] }>;
}

export interface SyncDatabase {
  transaction<T>(callback: (client: SyncSqlClient) => Promise<T>): Promise<T>;
}

export class SyncConflictError extends Error {}

interface RecordRow {
  table_name: SyncTable;
  entity_id: string;
  revision: number;
  deleted: boolean;
  data: JsonObject | null;
  warning: string | null;
}

export interface SnapshotImport {
  importId: string;
  numberFloor: number;
  records: { table: SyncTable; id: string; data: JsonObject }[];
}

function fromRow(row: RecordRow): SyncRecord {
  return {
    table: row.table_name,
    id: row.entity_id,
    revision: row.revision,
    deleted: row.deleted,
    data: row.data,
    ...(row.warning ? { warning: row.warning } : {}),
  };
}

const uniqueFields: Partial<Record<SyncTable, string>> = {
  UnitOfMeasurement: 'name', AccountGroup: 'name', Ledger: 'name', ItemGroup: 'name',
  SaleInvoice: 'invoiceNumber', EstimateQuote: 'documentNumber', SaleReturn: 'invoiceNumber',
  DebitNote: 'debitNoteNumber', SalesOrder: 'orderNumber', DeliveryChallan: 'challanNumber',
  CreditNote: 'creditNoteNumber', PurchaseInvoice: 'invoiceNumber', PurchaseOrder: 'orderNumber',
  PurchaseReturn: 'returnNumber',
};

const relationships = [
  ['AccountGroup', 'parentGroupId', 'AccountGroup'],
  ['Ledger', 'groupId', 'AccountGroup'],
  ['ItemGroup', 'parentGroupId', 'ItemGroup'],
  ['Item', 'groupId', 'ItemGroup'],
  ['Item', 'primaryUomId', 'UnitOfMeasurement'],
] as const;

export class SyncStore {
  private ready: Promise<void> | undefined;

  constructor(private database: SyncDatabase) {}

  async initialize() {
    if (!this.ready) {
      this.ready = this.database.transaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(1903120601)');
        for (const statement of syncSchemaStatements) await client.query(statement);
      }).catch((error) => {
        this.ready = undefined;
        throw error;
      });
    }
    return this.ready;
  }

  async status() {
    await this.initialize();
    return this.database.transaction(async (client) => {
      const devices = await client.query<{ role: string; device_id: string }>('SELECT role, device_id FROM erp_sync_devices ORDER BY role');
      const state = await client.query<{ initialized: boolean; has_records: boolean }>(
        'SELECT initialized, EXISTS (SELECT 1 FROM erp_sync_records WHERE deleted = FALSE) AS has_records FROM erp_sync_state WHERE id = 1'
      );
      return {
        hasRecords: state.rows[0].initialized && state.rows[0].has_records,
        devices: devices.rows.map((device) => ({ role: device.role, deviceId: device.device_id })),
      };
    });
  }

  async exchange(value: unknown): Promise<SyncResponse> {
    const request = parseSyncRequest(value);
    return this.exchangeRequest(request);
  }

  /** Operator-only, atomic SQLite migration. This is deliberately not an HTTP sync option. */
  async importSnapshot(snapshot: SnapshotImport): Promise<SyncResponse> {
    if (!/^[a-zA-Z0-9._:-]{8,120}$/.test(snapshot.importId) || !snapshot.records.length) {
      throw new SyncValidationError('Choose a non-empty snapshot with a permanent import ID.');
    }
    const request = parseSyncRequest({
      version: 1, role: 'laptop', deviceId: `snapshot:${snapshot.importId}`, cursor: 0,
      bootstrap: true, numberFloor: snapshot.numberFloor,
      operations: snapshot.records.map((record, index) => ({
        operationId: `import:${snapshot.importId}:${index}`, table: record.table, entityId: record.id,
        kind: 'put', baseRevision: 0, data: record.data,
      })),
    });
    return this.exchangeRequest(request, true);
  }

  private async exchangeRequest(request: SyncRequest, snapshotImport = false): Promise<SyncResponse> {
    await this.initialize();
    return this.database.transaction(async (client) => {
      // The shared state row serializes uploads from both devices and commits the cursor with the records.
      const state = await client.query<{ initialized: boolean; cursor: string | number; number_floor: string | number; browser_only: boolean }>(
        'SELECT initialized, cursor, number_floor, browser_only FROM erp_sync_state WHERE id = 1 FOR UPDATE'
      );
      let cursor = Number(state.rows[0].cursor);
      let numberFloor = Number(state.rows[0].number_floor);
      const initialized = state.rows[0].initialized;
      if (!snapshotImport && state.rows[0].browser_only && request.storage !== 'browser') {
        throw new SyncConflictError('This workspace now uses the shared website. Refresh the website on your device before syncing.');
      }
      if (request.cursor > cursor) throw new SyncConflictError('The cloud history changed. Reconnect using a fresh sync snapshot.');
      if (snapshotImport) {
        const occupied = await client.query<{ occupied: boolean }>(`SELECT
          EXISTS (SELECT 1 FROM erp_sync_records) OR EXISTS (SELECT 1 FROM erp_sync_devices)
          OR EXISTS (SELECT 1 FROM erp_sync_changes) OR EXISTS (SELECT 1 FROM erp_sync_operations) AS occupied`);
        if (initialized || cursor !== 0 || occupied.rows[0].occupied) {
          throw new SyncConflictError('The cloud workspace already contains data or paired devices. The snapshot was not imported.');
        }
      } else {
        await this.pairDevice(client, request);
      }
      const bootstrap = request.bootstrap === true && !initialized && request.role === 'laptop';
      if (bootstrap) numberFloor = Math.max(numberFloor, request.numberFloor || 0);
      if (!initialized && request.operations.length && !bootstrap) {
        throw new SyncConflictError('Sync the office laptop first to initialize the shared records.');
      }
      const results: SyncResult[] = [];
      for (const operation of request.operations) {
        const outcome = await this.applyOperation(client, request, operation, bootstrap, cursor);
        cursor = outcome.cursor;
        results.push(outcome.result);
        const record = outcome.result.record;
        const number = record.table === 'SaleInvoice' ? record.data?.invoiceNumber : record.table === 'DeliveryChallan' ? record.data?.challanNumber : null;
        if (outcome.result.status === 'applied' && typeof number === 'string' && /^\d+$/.test(number) && Number.isSafeInteger(Number(number))) {
          numberFloor = Math.max(numberFloor, Number(number));
        }
      }
      if (snapshotImport && results.some(result => result.status !== 'applied')) {
        throw new SyncValidationError('The snapshot has conflicting records. No records were imported.');
      }
      if (request.operations.length) await this.checkRelationships(client);
      await client.query('UPDATE erp_sync_state SET cursor = $1, initialized = $2, number_floor = $3, browser_only = browser_only OR $4 WHERE id = 1', [cursor, initialized || bootstrap, numberFloor, snapshotImport]);

      const page = await client.query<{ cursor: string | number; record: SyncRecord }>(
        'SELECT cursor, record FROM erp_sync_changes WHERE cursor > $1 ORDER BY cursor LIMIT $2',
        [request.cursor, SYNC_PAGE_SIZE + 1]
      );
      const changes = page.rows.slice(0, SYNC_PAGE_SIZE).map((row) => ({ cursor: Number(row.cursor), record: row.record }));
      const hasMore = page.rows.length > SYNC_PAGE_SIZE;
      return {
        version: 1,
        cursor: hasMore ? changes[changes.length - 1].cursor : cursor,
        hasMore,
        results,
        changes,
        numberFloor,
      };
    });
  }

  private async pairDevice(client: SyncSqlClient, request: SyncRequest) {
    const devices = await client.query<{ role: string; device_id: string }>('SELECT role, device_id FROM erp_sync_devices');
    const paired = devices.rows.find((device) => device.role === request.role);
    if (paired && paired.device_id !== request.deviceId) {
      throw new SyncConflictError(`A different ${request.role} is already paired. Use that device or restore its saved device identity.`);
    }
    if (devices.rows.some((device) => device.device_id === request.deviceId && device.role !== request.role)) {
      throw new SyncConflictError('This device is already paired with a different role.');
    }
    if (!paired) {
      await client.query('INSERT INTO erp_sync_devices (role, device_id) VALUES ($1, $2)', [request.role, request.deviceId]);
    }
  }

  private async getRecord(client: SyncSqlClient, table: SyncTable, id: string): Promise<SyncRecord | null> {
    const result = await client.query<RecordRow>(
      'SELECT table_name, entity_id, revision, deleted, data, warning FROM erp_sync_records WHERE table_name = $1 AND entity_id = $2',
      [table, id]
    );
    return result.rows[0] ? fromRow(result.rows[0]) : null;
  }

  private async applyOperation(client: SyncSqlClient, request: SyncRequest, operation: SyncOperation, bootstrap: boolean, cursor: number) {
    const hash = createHash('sha256').update(stableJson(operation)).digest('hex');
    const receipt = await client.query<{ device_id: string; payload_hash: string; result: SyncResult }>(
      'SELECT device_id, payload_hash, result FROM erp_sync_operations WHERE operation_id = $1', [operation.operationId]
    );
    if (receipt.rows[0]) {
      if (receipt.rows[0].device_id !== request.deviceId || receipt.rows[0].payload_hash !== hash) {
        throw new SyncValidationError('An operation ID was reused for a different change.');
      }
      return { cursor, result: receipt.rows[0].result };
    }

    const current = await this.getRecord(client, operation.table, operation.entityId);
    let data = operation.kind === 'put' ? normalizeRecordData(operation.table, operation.entityId, operation.data!) : null;
    let conflict: string | null = null;
    const empty: SyncRecord = { table: operation.table, id: operation.entityId, revision: 0, deleted: true, data: null };
    const unchanged = current && current.deleted === (operation.kind === 'delete') && sameRecordData(current.data, data);

    if (!unchanged && operation.baseRevision !== (current?.revision ?? 0)) {
      const base = await client.query<{ record: SyncRecord }>(
        'SELECT record FROM erp_sync_changes WHERE table_name = $1 AND entity_id = $2 AND revision = $3',
        [operation.table, operation.entityId, operation.baseRevision]
      );
      const merged = data && current && base.rows[0] ? mergePaymentAppend(base.rows[0].record, current, data) : null;
      if (merged) data = merged;
      else conflict = current?.deleted ? 'This record was deleted on the other device.' : 'This record changed on the other device. Review both versions.';
    }
    if (!conflict && data) conflict = await this.checkDocument(client, request, operation, current, data, bootstrap);

    let record = current ?? empty;
    let status: SyncResult['status'] = 'conflict';
    if (!conflict) {
      status = 'applied';
      if (!unchanged) {
        record = {
          table: operation.table,
          id: operation.entityId,
          revision: (current?.revision ?? 0) + 1,
          deleted: operation.kind === 'delete',
          data,
        };
        if (data) {
          const warning = recordWarning(operation.table, data);
          if (warning) record.warning = warning;
        }
        cursor += 1;
        await client.query(
          `INSERT INTO erp_sync_records (table_name, entity_id, revision, deleted, data, warning)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6)
           ON CONFLICT (table_name, entity_id) DO UPDATE SET
           revision = EXCLUDED.revision, deleted = EXCLUDED.deleted, data = EXCLUDED.data, warning = EXCLUDED.warning`,
          [record.table, record.id, record.revision, record.deleted, JSON.stringify(record.data), record.warning ?? null]
        );
        await client.query(
          'INSERT INTO erp_sync_changes (cursor, table_name, entity_id, revision, record) VALUES ($1, $2, $3, $4, $5::jsonb)',
          [cursor, record.table, record.id, record.revision, JSON.stringify(record)]
        );
      }
    }
    const result: SyncResult = {
      operationId: operation.operationId,
      status,
      record,
      ...(conflict || record.warning ? { reason: conflict || record.warning } : {}),
    };
    await client.query(
      'INSERT INTO erp_sync_operations (operation_id, device_id, payload_hash, result) VALUES ($1, $2, $3, $4::jsonb)',
      [operation.operationId, request.deviceId, hash, JSON.stringify(result)]
    );
    return { cursor, result };
  }

  private async checkDocument(client: SyncSqlClient, request: SyncRequest, operation: SyncOperation, current: SyncRecord | null, data: JsonObject, bootstrap: boolean) {
    const uniqueField = uniqueFields[operation.table];
    if (uniqueField && (typeof data[uniqueField] !== 'string' || !data[uniqueField].trim())) {
      throw new SyncValidationError(`${operation.table} requires ${uniqueField}.`);
    }
    if (uniqueField) {
      const duplicate = await client.query<{ entity_id: string }>(
        `SELECT entity_id FROM erp_sync_records WHERE table_name = $1 AND entity_id <> $2
         AND deleted = FALSE AND data ->> $3 = $4 LIMIT 1`,
        [operation.table, operation.entityId, uniqueField, data[uniqueField]]
      );
      if (duplicate.rows.length) return `Another ${operation.table} already uses this ${uniqueField}. Review the duplicate records.`;
    }
    if (operation.table !== 'SaleInvoice' && operation.table !== 'DeliveryChallan') return null;
    const numberField = operation.table === 'SaleInvoice' ? 'invoiceNumber' : 'challanNumber';
    const number = data[numberField] as string;
    if (current?.data && current.data[numberField] !== number) return 'A saved document number cannot be changed during sync.';
    if (current || bootstrap) return null;
    if (!/^\d+$/.test(number) || !Number.isSafeInteger(Number(number)) || Number(number) <= 0) {
      return 'New documents require a positive numeric document number.';
    }
    const parity = request.role === 'laptop' ? 1 : 0;
    if (Number(number) % 2 === parity) return null;
    // Converting a challan or creating its dispatch copy keeps the original number on either device.
    const sourceTable = operation.table === 'SaleInvoice' ? 'DeliveryChallan' : 'SaleInvoice';
    const sourceField = operation.table === 'SaleInvoice' ? 'challanNumber' : 'invoiceNumber';
    const source = await client.query(
      `SELECT entity_id FROM erp_sync_records WHERE table_name = $1 AND deleted = FALSE AND data ->> $2 = $3 LIMIT 1`,
      [sourceTable, sourceField, number]
    );
    return source.rows.length ? null : `New ${request.role} documents require ${parity ? 'odd' : 'even'} numbers.`;
  }

  private async checkRelationships(client: SyncSqlClient) {
    for (const [table, field, parent] of relationships) {
      const missing = await client.query(
        `SELECT child.entity_id FROM erp_sync_records child
         LEFT JOIN erp_sync_records parent ON parent.table_name = $3
           AND parent.entity_id = child.data ->> $2 AND parent.deleted = FALSE
         WHERE child.table_name = $1 AND child.deleted = FALSE
           AND child.data ->> $2 IS NOT NULL AND parent.entity_id IS NULL LIMIT 1`,
        [table, field, parent]
      );
      if (missing.rows.length) throw new SyncValidationError(`${table}.${field} references a missing record. Sync its master records first.`);
    }
  }
}
