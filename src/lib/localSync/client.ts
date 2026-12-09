import { MAX_SYNC_BYTES, syncTables, type JsonObject, type SyncOperation, type SyncRecord, type SyncRequest, type SyncResponse } from '@/lib/sync/protocol';
import { mergePaymentAppend, normalizeRecordData, sameRecordData } from '@/lib/sync/records';
import { canonicalData, getLocalDevice, localDatabasePath, numericNumber, withLocalDatabase, writeRecord, type LocalDatabase } from './database';
import { outboxRow, pendingOperations, putReplica, queueLocal, replicaRow, scanLocalChanges, statusFromDatabase, syncConfiguration } from './replica';

const activeSyncs = new Map<string, Promise<ReturnType<typeof statusFromDatabase>>>();

function acceptedRecord(record: SyncRecord): SyncRecord {
  if (!record || !syncTables.includes(record.table) || typeof record.id !== 'string' || !Number.isSafeInteger(record.revision) || record.revision < 0 || typeof record.deleted !== 'boolean') throw new Error('The sync server returned an invalid record.');
  if (record.deleted) return { ...record, data: null };
  if (!record.data || record.data.id !== record.id) throw new Error('The sync server returned an invalid record identifier.');
  return { ...record, data: normalizeRecordData(record.table, record.id, record.data) };
}

function saveConflict(db: LocalDatabase, record: SyncRecord, reason: string) {
  const previous = replicaRow(db, record.table, record.id);
  const pending = outboxRow(db, record.table, record.id);
  if (!pending) return;
  putReplica(db, record.table, record.id, record.revision, canonicalData(record.data), previous?.localData ?? null);
  db.prepare('UPDATE _erp_outbox SET conflict = ? WHERE tableName = ? AND entityId = ?')
    .run(JSON.stringify({ record, reason }), record.table, record.id);
}

function applyCloudRecord(db: LocalDatabase, record: SyncRecord, sent?: SyncOperation, conflictReason?: string) {
  const previous = replicaRow(db, record.table, record.id);
  let pending = outboxRow(db, record.table, record.id);
  const cloudData = canonicalData(record.data);
  // Another process may already have applied a later response while this one
  // was waiting for the SQLite lock. Old operation receipts cannot rewind it.
  if (previous && previous.revision > record.revision) return;
  // Reverting a field to its old cloud value can cancel the local queue while
  // an earlier value is still uploading. Preserve that later revert too.
  if (sent && !pending && previous && previous.localData !== canonicalData(sent.data)) {
    queueLocal(db, record.table, record.id, previous.revision, previous.localData);
    pending = outboxRow(db, record.table, record.id);
  }
  if (conflictReason) { saveConflict(db, record, conflictReason); return; }
  if (previous && previous.revision >= record.revision && !sent) return;
  if (pending && pending.operationId !== sent?.operationId) {
    const localData = pending.data === null ? null : JSON.parse(pending.data) as JsonObject;
    const baseData = sent?.data ?? (previous?.serverData ? JSON.parse(previous.serverData) as JsonObject : null);
    let rebasedData = localData;
    let conflict = pending.conflict;
    if (sent && conflict) {
      const observed = JSON.parse(conflict) as { record: SyncRecord };
      if (observed.record.revision === record.revision && sameRecordData(observed.record.data, record.data)) conflict = null;
    }
    if (!sameRecordData(baseData, record.data)) {
      const merged = baseData && localData ? mergePaymentAppend({ table: record.table, id: record.id, revision: previous?.revision ?? 0, deleted: false, data: baseData }, record, localData) : null;
      if (!merged) { saveConflict(db, record, 'This record changed on both devices. Choose which version to keep.'); return; }
      rebasedData = merged;
    }
    const rebased = canonicalData(rebasedData);
    if (rebased !== pending.data) writeRecord(db, record.table, record.id, rebasedData);
    putReplica(db, record.table, record.id, record.revision, cloudData, rebased);
    if (rebased === cloudData && !conflict) {
      db.prepare('DELETE FROM _erp_outbox WHERE tableName = ? AND entityId = ?').run(record.table, record.id);
    } else if (pending.baseRevision !== record.revision || rebased !== pending.data || conflict !== pending.conflict) {
      // Keep the UUID when a concurrent Next/daemon response has already
      // rebased the identical payload; receipt hashes must remain stable.
      queueLocal(db, record.table, record.id, record.revision, rebased, conflict);
    }
    return;
  }
  writeRecord(db, record.table, record.id, record.data);
  putReplica(db, record.table, record.id, record.revision, cloudData, cloudData);
  if (pending && pending.operationId === sent?.operationId) {
    db.prepare('DELETE FROM _erp_outbox WHERE tableName = ? AND entityId = ? AND operationId = ?')
      .run(record.table, record.id, sent.operationId);
  }
}

function applyResponses(deviceId: string, operations: SyncOperation[], responses: SyncResponse[]) {
  return withLocalDatabase((db) => db.transaction(() => {
    if (getLocalDevice(db).deviceId !== deviceId) throw new Error('The sync device identity changed during this request. Retry on the restored laptop.');
    // A form may have saved while the network request was in flight.
    scanLocalChanges(db);
    db.exec('PRAGMA defer_foreign_keys = ON');
    const sent = new Map(operations.map((operation) => [operation.operationId, operation]));
    const tasks: { record: SyncRecord; sent?: SyncOperation; reason?: string; order: number }[] = [];
    for (const response of responses) {
      for (const result of response.results) {
        const operation = sent.get(result.operationId);
        if (!operation) throw new Error('The sync server returned an unknown operation.');
        if (result.record.table !== operation.table || result.record.id !== operation.entityId) throw new Error('The sync server acknowledged a different record.');
        tasks.push({ record: acceptedRecord(result.record), sent: operation, reason: result.status === 'conflict' ? result.reason || 'This record changed on both devices.' : undefined, order: 0 });
      }
      for (const change of response.changes) tasks.push({ record: acceptedRecord(change.record), order: 1 });
    }
    // Parent rows are inserted before child rows; deletes run in reverse order.
    tasks.sort((a, b) => Number(a.record.deleted) - Number(b.record.deleted) || (a.record.deleted ? -1 : 1) * (syncTables.indexOf(a.record.table) - syncTables.indexOf(b.record.table)) || a.record.revision - b.record.revision || a.order - b.order);
    for (const task of tasks) applyCloudRecord(db, task.record, task.sent, task.reason);
    const cursor = responses[responses.length - 1].cursor;
    const device = getLocalDevice(db);
    let highWater = device.numberFloor;
    const restoredFloor = (responses[responses.length - 1] as SyncResponse & { numberFloor?: number }).numberFloor;
    if (device.restorePending && restoredFloor !== undefined) highWater = Math.max(highWater, restoredFloor);
    const parity = device.role === 'laptop' ? 1 : 0;
    for (const { record } of tasks) {
      const number = numericNumber(record.table === 'SaleInvoice' ? record.data?.invoiceNumber : record.table === 'DeliveryChallan' ? record.data?.challanNumber : undefined);
      if (number % 2 === parity) highWater = Math.max(highWater, number);
    }
    // A restored identity must learn numbers issued after its backup, including
    // documents subsequently deleted in the downloaded history, before reuse.
    db.prepare('UPDATE _erp_device SET cursor = ?, lastSyncAt = ?, lastError = NULL, numberFloor = ?, restorePending = 0 WHERE id = 1').run(Math.max(cursor, device.cursor), new Date().toISOString(), highWater);
    return statusFromDatabase(db);
  }).immediate());
}

async function requestSync(request: SyncRequest, endpoint: string, token: string, transport: typeof fetch) {
  const body = JSON.stringify(request);
  if (Buffer.byteLength(body) > MAX_SYNC_BYTES) throw new Error('The queued sync batch is too large. Contact support before retrying.');
  const response = await transport(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body, cache: 'no-store', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`The sync server could not accept the request (HTTP ${response.status}).`);
  const result = await response.json() as SyncResponse;
  if (result?.version !== 1 || !Number.isSafeInteger(result.cursor) || result.cursor < request.cursor || typeof result.hasMore !== 'boolean' || !Array.isArray(result.results) || !Array.isArray(result.changes)) throw new Error('The sync server returned an invalid response.');
  const floor = (result as SyncResponse & { numberFloor?: number }).numberFloor;
  if (floor !== undefined && (!Number.isSafeInteger(floor) || floor < 0)) throw new Error('The sync server returned an invalid document number floor.');
  if (result.results.length !== request.operations.length || new Set(result.results.map((entry) => entry.operationId)).size !== request.operations.length) throw new Error('The sync server did not acknowledge every queued operation.');
  return result;
}

async function performSync(transport: typeof fetch) {
  const configuration = syncConfiguration();
  if (!configuration) {
    return withLocalDatabase((db) => db.transaction(() => { scanLocalChanges(db); return statusFromDatabase(db); }).immediate());
  }
  try {
    // Bound a single foreground request, retaining remaining operations for the next automatic run.
    for (let batch = 0; batch < 10; batch++) {
      const { device, operations, numberFloor } = withLocalDatabase((db) => db.transaction(() => {
        scanLocalChanges(db);
        const device = getLocalDevice(db);
        const queued = db.prepare('SELECT COUNT(*) AS count FROM _erp_outbox WHERE conflict IS NULL').get() as { count: number };
        if (device.role === 'laptop' && device.cursor === 0 && queued.count > 5000) throw new Error('The sync initial import exceeds 5,000 records. Keep using the laptop and arrange a larger initial import before pairing the phone.');
        const sequence = db.prepare('SELECT lastNumber FROM DocumentSequence WHERE id = ?').get('sales-challan') as { lastNumber: number } | undefined;
        return { device, operations: pendingOperations(db, device.role === 'laptop' && device.cursor === 0 ? 5000 : 500), numberFloor: Math.max(device.numberFloor, sequence?.lastNumber ?? 0) };
      }).immediate());
      const initial: SyncRequest = { version: 1, deviceId: device.deviceId, role: device.role, cursor: device.cursor, operations, ...(device.role === 'laptop' && device.cursor === 0 ? { bootstrap: true, numberFloor } : {}) };
      const responses = [await requestSync(initial, configuration.endpoint, configuration.token, transport)];
      while (responses[responses.length - 1].hasMore) {
        if (responses.length >= 100) throw new Error('The sync download is too large for one attempt. Retry when online.');
        const cursor = responses[responses.length - 1].cursor;
        const next = await requestSync({ version: 1, deviceId: device.deviceId, role: device.role, cursor, operations: [] }, configuration.endpoint, configuration.token, transport);
        if (next.hasMore && next.cursor <= cursor) throw new Error('The sync server did not advance its download cursor.');
        responses.push(next);
      }
      const status = applyResponses(device.deviceId, operations, responses);
      if (!status.pending || !operations.length) return status;
    }
    return withLocalDatabase(statusFromDatabase);
  } catch (error) {
    // Store an actionable error without response bodies, tokens, or remote URLs.
    const message = error instanceof Error && /^(The sync|This sync)/.test(error.message) ? error.message : 'The sync could not complete. Your changes are saved on this laptop and will retry automatically.';
    return withLocalDatabase((db) => { db.prepare('UPDATE _erp_device SET lastError = ? WHERE id = 1').run(message); return statusFromDatabase(db); });
  }
}

export function syncLocalDatabase(transport: typeof fetch = fetch) {
  const key = localDatabasePath();
  const current = activeSyncs.get(key);
  if (current) return current;
  const pending = performSync(transport).finally(() => { activeSyncs.delete(key); });
  activeSyncs.set(key, pending);
  return pending;
}
