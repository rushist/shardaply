import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { syncTables, type JsonObject, type SyncTable } from './sync/protocol';
import { normalizeRecordData, stableJson } from './sync/records';
import { canonicalData, getLocalDevice, numericNumber, openLocalDatabase, readTable, withLocalDatabase, writeRecord, type LocalDatabase, type LocalDevice } from './localSync/database';
import { scanLocalChanges } from './localSync/replica';

const tableNames = {
  Company: 'company', UnitOfMeasurement: 'units', AccountGroup: 'accountGroups', Ledger: 'ledgers',
  ItemGroup: 'itemGroups', Item: 'items', ItemConfiguration: 'itemConfiguration', SaleInvoice: 'sales',
  EstimateQuote: 'estimates', SaleReturn: 'saleReturns', DebitNote: 'debitNotes', SalesOrder: 'salesOrders',
  DeliveryChallan: 'deliveryChallans', CreditNote: 'creditNotes', PurchaseInvoice: 'purchases',
  PurchaseOrder: 'purchaseOrders', PurchaseReturn: 'purchaseReturns',
} as const satisfies Record<SyncTable, string>;

interface ReplicaBackup { tableName: SyncTable; entityId: string; revision: number; serverData: string | null; localData: string | null }
interface OutboxBackup { tableName: SyncTable; entityId: string; operationId: string; baseRevision: number; kind: 'put' | 'delete'; data: string | null; conflict: string | null }
type BackupTables = Record<typeof tableNames[SyncTable], JsonObject[]> & { documentSequence: { id: string; lastNumber: number }[] };

export interface DatabaseBackup {
  version: '2.0.0';
  timestamp: string;
  tables: BackupTables;
  localSync: { device: LocalDevice; replicas: ReplicaBackup[]; outbox: OutboxBackup[] };
  checksum: string;
}

function checksum(value: Omit<DatabaseBackup, 'checksum'>) {
  return createHash('sha256').update(stableJson(value)).digest('hex');
}

function snapshot(db: LocalDatabase): DatabaseBackup {
  scanLocalChanges(db);
  const tables = Object.fromEntries(syncTables.map((table) => [tableNames[table], readTable(db, table)])) as BackupTables;
  tables.documentSequence = db.prepare('SELECT id, lastNumber FROM DocumentSequence ORDER BY id').all() as BackupTables['documentSequence'];
  const payload = {
    version: '2.0.0' as const,
    timestamp: new Date().toISOString(),
    tables,
    localSync: {
      device: getLocalDevice(db),
      replicas: db.prepare('SELECT * FROM _erp_replica ORDER BY tableName, entityId').all() as ReplicaBackup[],
      outbox: db.prepare('SELECT * FROM _erp_outbox ORDER BY tableName, entityId').all() as OutboxBackup[],
    },
  };
  return { ...payload, checksum: checksum(payload) };
}

/** All business data, numbering, identity and pending work share one SQLite read transaction. */
export async function exportDatabaseToJson(): Promise<DatabaseBackup> {
  return withLocalDatabase((db) => db.transaction(() => snapshot(db)).immediate());
}

function jsonData(table: SyncTable, id: string, value: string | null) {
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error('Invalid backup sync record.');
  return canonicalData(normalizeRecordData(table, id, JSON.parse(value) as JsonObject));
}

function validateBackup(value: unknown): DatabaseBackup {
  if (!value || typeof value !== 'object') throw new Error('Choose a complete ERP backup.');
  const backup = value as DatabaseBackup;
  if (backup.version !== '2.0.0' || !backup.tables || !backup.localSync || typeof backup.checksum !== 'string') throw new Error('This backup predates complete offline backups. Use a version 2 backup or recover its original SQLite file.');
  const { checksum: expected, ...payload } = backup;
  if (expected !== checksum(payload)) throw new Error('The backup is incomplete or changed. Its checksum does not match.');
  const device = backup.localSync.device;
  if (!device || device.role !== 'laptop' || typeof device.deviceId !== 'string' || !device.deviceId || !Number.isSafeInteger(device.cursor) || device.cursor < 0 || !Number.isSafeInteger(device.numberFloor) || device.numberFloor < 0) throw new Error('Restore a backup made by the office laptop.');
  if (!Array.isArray(backup.localSync.replicas) || !Array.isArray(backup.localSync.outbox) || !Array.isArray(backup.tables.documentSequence)) throw new Error('The backup is missing its sync history or document sequence.');
  const records = new Map<string, string | null>();
  for (const table of syncTables) {
    const entries = backup.tables[tableNames[table]];
    if (!Array.isArray(entries)) throw new Error(`The backup is missing ${table}.`);
    for (const data of entries) {
      if (!data || typeof data.id !== 'string' || !data.id) throw new Error(`Invalid ${table} backup record.`);
      const key = `${table}/${data.id}`;
      if (records.has(key)) throw new Error(`Duplicate ${table} backup record.`);
      records.set(key, canonicalData(normalizeRecordData(table, data.id, data)));
    }
  }
  const replicas = new Set<string>();
  for (const row of backup.localSync.replicas) {
    if (!syncTables.includes(row.tableName) || typeof row.entityId !== 'string' || !Number.isSafeInteger(row.revision) || row.revision < 0) throw new Error('Invalid backup sync revision.');
    const key = `${row.tableName}/${row.entityId}`;
    if (replicas.has(key)) throw new Error('Duplicate backup sync revision.');
    replicas.add(key);
    jsonData(row.tableName, row.entityId, row.serverData);
    if (jsonData(row.tableName, row.entityId, row.localData) !== (records.get(key) ?? null)) throw new Error('The backup data and its sync history disagree.');
  }
  if ([...records.keys()].some((key) => !replicas.has(key))) throw new Error('The backup is missing record sync history.');
  const operationIds = new Set<string>();
  const operationEntities = new Set<string>();
  for (const row of backup.localSync.outbox) {
    const key = `${row.tableName}/${row.entityId}`;
    if (!syncTables.includes(row.tableName) || !replicas.has(key) || !Number.isSafeInteger(row.baseRevision) || row.baseRevision < 0 || typeof row.operationId !== 'string' || !row.operationId || operationIds.has(row.operationId) || operationEntities.has(key) || !['put', 'delete'].includes(row.kind)) throw new Error('Invalid pending backup operation.');
    if (jsonData(row.tableName, row.entityId, row.data) !== (records.get(key) ?? null) || (row.kind === 'delete') !== (row.data === null)) throw new Error('The backup pending changes disagree with its records.');
    if (row.conflict !== null) {
      const conflict = JSON.parse(row.conflict) as { record: { table: SyncTable; id: string; revision: number; data: JsonObject | null }; reason: string };
      if (conflict.record?.table !== row.tableName || conflict.record?.id !== row.entityId || !Number.isSafeInteger(conflict.record?.revision) || typeof conflict.reason !== 'string') throw new Error('Invalid backup conflict.');
    }
    operationIds.add(row.operationId);
    operationEntities.add(key);
  }
  for (const row of backup.tables.documentSequence) if (row.id !== 'sales-challan' || !Number.isSafeInteger(row.lastNumber) || row.lastNumber < 0) throw new Error('Invalid backup document sequence.');
  return backup;
}

function contentFingerprint(backup: DatabaseBackup) {
  return stableJson({ tables: backup.tables, localSync: backup.localSync });
}

function checkRestore(current: DatabaseBackup, incoming: DatabaseBackup) {
  const existing = current.localSync.device;
  const restored = incoming.localSync.device;
  const populated = current.localSync.replicas.length > 0 || current.tables.documentSequence.some((entry) => entry.lastNumber > 0) || existing.cursor > 0;
  if (existing.role !== 'laptop') throw new Error('Restore backups on the office laptop.');
  if (populated && existing.deviceId !== restored.deviceId) throw new Error('This backup belongs to another laptop identity. Restore it only to an empty laptop database.');
  if (existing.cursor > restored.cursor) throw new Error('This backup is older than records already synced on this laptop. Keep the current database and sync it instead.');
  if (existing.cursor > 0 && current.localSync.outbox.some((operation) => !incoming.localSync.outbox.some((entry) => stableJson(entry) === stableJson(operation)))) throw new Error('This laptop has pending work absent from the backup. Sync or export that work before restoring.');
  if (existing.cursor > 0 && stableJson(current.localSync.replicas.map(({ tableName, entityId, revision, serverData }) => ({ tableName, entityId, revision, serverData }))) !== stableJson(incoming.localSync.replicas.map(({ tableName, entityId, revision, serverData }) => ({ tableName, entityId, revision, serverData })))) throw new Error('The backup sync history differs from this laptop. Recover onto an empty database and sync before creating documents.');
}

export async function importDatabaseFromJson(value: unknown): Promise<{ success: boolean; message: string; counts: Record<string, number> }> {
  const backup = validateBackup(value);
  const before = await exportDatabaseToJson();
  checkRestore(before, backup);
  await createDatabaseFileSnapshot('pre_import_safety_backup');
  return withLocalDatabase((db) => db.transaction(() => {
    const current = snapshot(db);
    if (contentFingerprint(current) !== contentFingerprint(before)) throw new Error('Records changed while preparing the safety backup. Retry the restore.');
    checkRestore(current, backup);
    db.exec('PRAGMA defer_foreign_keys = ON');
    // Preserve every number already issued here, even when restoring an older offline snapshot.
    let highWater = Math.max(current.localSync.device.numberFloor, backup.localSync.device.numberFloor, ...current.tables.documentSequence.map((entry) => entry.lastNumber), ...backup.tables.documentSequence.map((entry) => entry.lastNumber));
    for (const data of [...current.tables.sales, ...backup.tables.sales]) highWater = Math.max(highWater, numericNumber(data.invoiceNumber));
    for (const data of [...current.tables.deliveryChallans, ...backup.tables.deliveryChallans]) highWater = Math.max(highWater, numericNumber(data.challanNumber));
    for (const table of [...syncTables].reverse()) db.prepare(`DELETE FROM "${table}"`).run();
    for (const table of syncTables) for (const data of backup.tables[tableNames[table]]) writeRecord(db, table, data.id as string, data);
    db.prepare('DELETE FROM DocumentSequence').run();
    db.prepare('INSERT INTO DocumentSequence (id, lastNumber) VALUES (?, ?)').run('sales-challan', highWater);
    db.prepare('DELETE FROM _erp_replica').run();
    db.prepare('DELETE FROM _erp_outbox').run();
    for (const row of backup.localSync.replicas) db.prepare('INSERT INTO _erp_replica (tableName, entityId, revision, serverData, localData) VALUES (?, ?, ?, ?, ?)').run(row.tableName, row.entityId, row.revision, row.serverData, row.localData);
    for (const row of backup.localSync.outbox) db.prepare('INSERT INTO _erp_outbox (tableName, entityId, operationId, baseRevision, kind, data, conflict) VALUES (?, ?, ?, ?, ?, ?, ?)').run(row.tableName, row.entityId, row.operationId, row.baseRevision, row.kind, row.data, row.conflict);
    const device = backup.localSync.device;
    const needsSync = device.cursor > 0 || Boolean(device.restorePending);
    db.prepare('UPDATE _erp_device SET deviceId = ?, role = ?, cursor = ?, numberFloor = ?, lastSyncAt = ?, lastError = ?, restorePending = ? WHERE id = 1').run(device.deviceId, 'laptop', device.cursor, highWater, device.lastSyncAt, needsSync ? 'Sync restored records before creating a new bill or challan.' : null, Number(needsSync));
    const counts = Object.fromEntries(syncTables.map((table) => [tableNames[table], backup.tables[tableNames[table]].length]));
    return { success: true, message: needsSync ? 'Backup restored. Sync this laptop before creating a new bill or challan.' : 'Complete database backup restored.', counts };
  }).immediate());
}

/** SQLite's online backup API includes committed WAL pages in a consistent full database. */
export async function createDatabaseFileSnapshot(prefix = 'erp_backup'): Promise<string> {
  if (!/^[a-z0-9_-]+$/i.test(prefix)) throw new Error('Choose a valid snapshot name.');
  const backupsDir = path.resolve(process.cwd(), 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const filename = `${prefix}_${new Date().toISOString().replace(/[:.]/g, '-')}_${randomUUID()}.db`;
  const db = openLocalDatabase();
  try { await db.backup(path.join(backupsDir, filename)); }
  finally { db.close(); }
  return filename;
}
