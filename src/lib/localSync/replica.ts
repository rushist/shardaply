import { randomUUID } from 'node:crypto';
import { syncTables, type JsonObject, type SyncOperation, type SyncRecord, type SyncTable } from '@/lib/sync/protocol';
import { normalizeRecordData, recordWarning } from '@/lib/sync/records';
import { canonicalData, getLocalDevice, readTable, withLocalDatabase, writeRecord, type LocalDatabase } from './database';

interface ReplicaRow { tableName: SyncTable; entityId: string; revision: number; serverData: string | null; localData: string | null }
export interface OutboxRow { tableName: SyncTable; entityId: string; operationId: string; baseRevision: number; kind: 'put' | 'delete'; data: string | null; conflict: string | null }
export interface LocalConflict { table: SyncTable; id: string; local: JsonObject | null; cloud: SyncRecord; reason: string }

export function replicaRow(db: LocalDatabase, table: SyncTable, id: string) {
  return db.prepare('SELECT * FROM _erp_replica WHERE tableName = ? AND entityId = ?').get(table, id) as ReplicaRow | undefined;
}

export function outboxRow(db: LocalDatabase, table: SyncTable, id: string) {
  return db.prepare('SELECT * FROM _erp_outbox WHERE tableName = ? AND entityId = ?').get(table, id) as OutboxRow | undefined;
}

export function putReplica(db: LocalDatabase, table: SyncTable, id: string, revision: number, serverData: string | null, localData: string | null) {
  db.prepare('INSERT INTO _erp_replica (tableName, entityId, revision, serverData, localData) VALUES (?, ?, ?, ?, ?) ON CONFLICT(tableName, entityId) DO UPDATE SET revision=excluded.revision, serverData=excluded.serverData, localData=excluded.localData')
    .run(table, id, revision, serverData, localData);
}

export function queueLocal(db: LocalDatabase, table: SyncTable, id: string, revision: number, data: string | null, conflict: string | null = null) {
  db.prepare('INSERT INTO _erp_outbox (tableName, entityId, operationId, baseRevision, kind, data, conflict) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(tableName, entityId) DO UPDATE SET operationId=excluded.operationId, baseRevision=excluded.baseRevision, kind=excluded.kind, data=excluded.data, conflict=excluded.conflict')
    .run(table, id, randomUUID(), revision, data === null ? 'delete' : 'put', data, conflict);
}

/** Diff every business table so existing Prisma routes also participate in sync. */
export function scanLocalChanges(db: LocalDatabase) {
  for (const table of syncTables) {
    const seen = new Set<string>();
    for (const raw of readTable(db, table)) {
      const id = raw.id as string;
      seen.add(id);
      const data = canonicalData(normalizeRecordData(table, id, raw));
      const previous = replicaRow(db, table, id);
      if (previous?.localData === data) continue;
      const pending = outboxRow(db, table, id);
      putReplica(db, table, id, previous?.revision ?? 0, previous?.serverData ?? null, data);
      // An edit back to the accepted cloud value cancels a queued change.
      if (previous && previous.serverData === data && !pending?.conflict) {
        db.prepare('DELETE FROM _erp_outbox WHERE tableName = ? AND entityId = ?').run(table, id);
      } else {
        queueLocal(db, table, id, previous?.revision ?? 0, data, pending?.conflict ?? null);
      }
    }
    const previousRows = db.prepare('SELECT * FROM _erp_replica WHERE tableName = ? AND localData IS NOT NULL').all(table) as ReplicaRow[];
    for (const previous of previousRows) {
      if (seen.has(previous.entityId)) continue;
      const pending = outboxRow(db, table, previous.entityId);
      putReplica(db, table, previous.entityId, previous.revision, previous.serverData, null);
      if (previous.revision === 0 && previous.serverData === null && !pending?.conflict) {
        db.prepare('DELETE FROM _erp_outbox WHERE tableName = ? AND entityId = ?').run(table, previous.entityId);
      } else {
        queueLocal(db, table, previous.entityId, previous.revision, null, pending?.conflict ?? null);
      }
    }
  }
}

export function pendingOperations(db: LocalDatabase, limit = 500): SyncOperation[] {
  const rows = db.prepare('SELECT * FROM _erp_outbox WHERE conflict IS NULL ORDER BY tableName, entityId').all() as OutboxRow[];
  const operations: SyncOperation[] = rows.map((row) => ({ operationId: row.operationId, table: row.tableName, entityId: row.entityId, baseRevision: row.baseRevision, kind: row.kind, data: row.data === null ? null : JSON.parse(row.data) }));
  const byId = new Map(operations.map((operation) => [`${operation.table}/${operation.entityId}`, operation]));
  const ordered: SyncOperation[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const relationships: Partial<Record<SyncTable, [string, SyncTable][]>> = { AccountGroup: [['parentGroupId', 'AccountGroup']], ItemGroup: [['parentGroupId', 'ItemGroup']], Ledger: [['groupId', 'AccountGroup']], Item: [['groupId', 'ItemGroup'], ['primaryUomId', 'UnitOfMeasurement']] };
  const visit = (operation: SyncOperation) => {
    if (visited.has(operation.operationId) || visiting.has(operation.operationId)) return;
    visiting.add(operation.operationId);
    for (const [field, table] of relationships[operation.table] ?? []) {
      const parent = byId.get(`${table}/${operation.data?.[field]}`);
      if (parent?.kind === 'put') visit(parent);
    }
    visiting.delete(operation.operationId);
    visited.add(operation.operationId);
    ordered.push(operation);
  };
  operations.sort((a, b) => Number(a.kind === 'delete') - Number(b.kind === 'delete') || (a.kind === 'delete' ? -1 : 1) * (syncTables.indexOf(a.table) - syncTables.indexOf(b.table)));
  operations.forEach(visit);
  return ordered.slice(0, limit);
}

export function localRecords(db: LocalDatabase): SyncRecord[] {
  const rows = db.prepare('SELECT * FROM _erp_replica ORDER BY tableName, entityId').all() as ReplicaRow[];
  return rows.map((row) => {
    const data = row.localData === null ? null : JSON.parse(row.localData) as JsonObject;
    return { table: row.tableName, id: row.entityId, revision: row.revision, deleted: data === null, data, ...(data && recordWarning(row.tableName, data) ? { warning: recordWarning(row.tableName, data) } : {}) };
  });
}

export function syncConfiguration() {
  const endpoint = process.env.ERP_SYNC_URL?.trim();
  const token = process.env.ERP_SYNC_TOKEN?.trim();
  if (!endpoint || !token) return null;
  try {
    const url = new URL(endpoint);
    if (url.username || url.password || !['http:', 'https:'].includes(url.protocol)) return null;
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return null;
    return { endpoint: url.toString(), token };
  } catch { return null; }
}

export function statusFromDatabase(db: LocalDatabase) {
  const device = getLocalDevice(db);
  const sequence = db.prepare('SELECT lastNumber FROM DocumentSequence WHERE id = ?').get('sales-challan') as { lastNumber: number } | undefined;
  const numberFloor = Math.max(device.numberFloor, sequence?.lastNumber ?? 0);
  const count = db.prepare('SELECT COUNT(*) AS count FROM _erp_outbox WHERE conflict IS NULL').get() as { count: number };
  const rows = db.prepare('SELECT * FROM _erp_outbox WHERE conflict IS NOT NULL ORDER BY tableName, entityId').all() as OutboxRow[];
  const conflicts: LocalConflict[] = rows.map((row) => {
    const conflict = JSON.parse(row.conflict!) as { record: SyncRecord; reason: string };
    return { table: row.tableName, id: row.entityId, local: row.data === null ? null : JSON.parse(row.data), cloud: conflict.record, reason: conflict.reason };
  });
  const recordWarnings = readTable(db, 'SaleInvoice').flatMap((data) => {
    const message = recordWarning('SaleInvoice', data);
    return message ? [{ table: 'SaleInvoice' as const, id: data.id as string, message }] : [];
  });
  return { deviceId: device.deviceId, role: device.role, cursor: device.cursor, numberFloor, configured: Boolean(syncConfiguration()), pending: count.count, conflicts, lastSyncAt: device.lastSyncAt, error: device.lastError, restorePending: Boolean(device.restorePending), recordWarnings };
}

export function getLocalSyncStatus() {
  return withLocalDatabase((db) => db.transaction(() => { scanLocalChanges(db); return statusFromDatabase(db); }).immediate());
}

export function getLocalSnapshot() {
  return withLocalDatabase((db) => db.transaction(() => { scanLocalChanges(db); return { version: 1 as const, ...statusFromDatabase(db), records: localRecords(db) }; }).immediate());
}

export function resolveLocalConflict(table: SyncTable, id: string, choice: 'local' | 'cloud') {
  return withLocalDatabase((db) => db.transaction(() => {
    scanLocalChanges(db);
    const row = outboxRow(db, table, id);
    if (!row?.conflict) throw new Error('This sync conflict has already been resolved.');
    const { record } = JSON.parse(row.conflict) as { record: SyncRecord };
    const serverData = canonicalData(record.data);
    if (choice === 'local') {
      putReplica(db, table, id, record.revision, serverData, row.data);
      queueLocal(db, table, id, record.revision, row.data);
    } else {
      writeRecord(db, table, id, record.data);
      putReplica(db, table, id, record.revision, serverData, serverData);
      db.prepare('DELETE FROM _erp_outbox WHERE tableName = ? AND entityId = ?').run(table, id);
    }
    return statusFromDatabase(db);
  }).immediate());
}
