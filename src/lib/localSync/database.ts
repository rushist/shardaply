import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { DeviceRole, JsonObject, JsonValue, SyncTable } from '@/lib/sync/protocol';

interface Statement {
  all(...values: unknown[]): unknown[];
  get(...values: unknown[]): unknown;
  run(...values: unknown[]): { changes: number };
}

export interface LocalDatabase {
  prepare(sql: string): Statement;
  exec(sql: string): void;
  transaction<T>(work: () => T): { (): T; immediate(): T };
  close(): void;
  backup(destination: string): Promise<unknown>;
}

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3') as new (filename: string, options?: { timeout: number }) => LocalDatabase;

export interface LocalDevice {
  deviceId: string;
  role: DeviceRole;
  cursor: number;
  numberFloor: number;
  lastSyncAt: string | null;
  lastError: string | null;
  restorePending: number;
}

const metadataSchema = `
CREATE TABLE IF NOT EXISTS _erp_device (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  deviceId TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('laptop', 'phone')),
  cursor INTEGER NOT NULL DEFAULT 0,
  numberFloor INTEGER NOT NULL DEFAULT 0,
  lastSyncAt TEXT,
  lastError TEXT,
  restorePending INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS _erp_replica (
  tableName TEXT NOT NULL,
  entityId TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  serverData TEXT,
  localData TEXT,
  PRIMARY KEY (tableName, entityId)
);
CREATE TABLE IF NOT EXISTS _erp_outbox (
  tableName TEXT NOT NULL,
  entityId TEXT NOT NULL,
  operationId TEXT NOT NULL UNIQUE,
  baseRevision INTEGER NOT NULL,
  kind TEXT NOT NULL,
  data TEXT,
  conflict TEXT,
  PRIMARY KEY (tableName, entityId)
);
`;

export function localDatabasePath() {
  return path.resolve(process.cwd(), 'dev.db');
}

export function numericNumber(value: unknown) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return 0;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : 0;
}

export function initializeLocalDatabase(db: LocalDatabase) {
  const initialized = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = '_erp_device'").get();
  if (initialized) {
    const columns = db.prepare('PRAGMA table_info(_erp_device)').all() as { name: string }[];
    if (!columns.some((column) => column.name === 'restorePending')) db.exec('ALTER TABLE _erp_device ADD COLUMN restorePending INTEGER NOT NULL DEFAULT 0');
    return;
  }
  db.transaction(() => {
    db.exec(metadataSchema);
    let highest = 0;
    for (const [table, column] of [['SaleInvoice', 'invoiceNumber'], ['DeliveryChallan', 'challanNumber']]) {
      const exists = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
      if (!exists) continue;
      for (const row of db.prepare(`SELECT "${column}" AS number FROM "${table}"`).all() as { number: string }[]) {
        highest = Math.max(highest, numericNumber(row.number));
      }
    }
    const sequence = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'DocumentSequence'").get();
    if (sequence) {
      const row = db.prepare('SELECT lastNumber FROM DocumentSequence WHERE id = ?').get('sales-challan') as { lastNumber: number } | undefined;
      highest = Math.max(highest, row?.lastNumber || 0);
    }
    const role = process.env.ERP_DEVICE_ROLE === 'phone' ? 'phone' : 'laptop';
    db.prepare('INSERT OR IGNORE INTO _erp_device (id, deviceId, role, numberFloor) VALUES (1, ?, ?, ?)')
      .run(randomUUID(), role, highest);
  }).immediate();
}

export function openLocalDatabase() {
  const db = new Database(localDatabasePath(), { timeout: 10000 });
  try {
    db.exec('PRAGMA foreign_keys = ON');
    initializeLocalDatabase(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function withLocalDatabase<T>(work: (db: LocalDatabase) => T): T {
  const db = openLocalDatabase();
  try {
    return work(db);
  } finally {
    db.close();
  }
}

export function getLocalDevice(db?: LocalDatabase): LocalDevice {
  const read = (connection: LocalDatabase) => connection.prepare('SELECT deviceId, role, cursor, numberFloor, lastSyncAt, lastError, restorePending FROM _erp_device WHERE id = 1').get() as LocalDevice;
  return db ? read(db) : withLocalDatabase(read);
}

function orderedValue(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(orderedValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, orderedValue(value[key])]));
  }
  return value;
}

export function canonicalData(data: JsonObject | null) {
  return data === null ? null : JSON.stringify(orderedValue(data));
}

interface Column { name: string; type: string }

export function tableColumns(db: LocalDatabase, table: SyncTable): Column[] {
  return db.prepare(`PRAGMA table_info("${table}")`).all() as Column[];
}

export function readTable(db: LocalDatabase, table: SyncTable): JsonObject[] {
  const columns = tableColumns(db, table);
  if (!columns.length) throw new Error(`The local ${table} table is missing. Update the laptop database before syncing.`);
  const rows = db.prepare(`SELECT * FROM "${table}" ORDER BY id`).all() as Record<string, JsonValue>[];
  return rows.map((row) => {
    const data: JsonObject = { ...row };
    for (const column of columns) {
      const value = data[column.name];
      if (value === null || value === undefined) continue;
      if (column.type.toUpperCase() === 'BOOLEAN') data[column.name] = Boolean(value);
      if (column.type.toUpperCase() === 'DATETIME') {
        const date = new Date(value as string | number);
        if (Number.isFinite(date.getTime())) data[column.name] = date.toISOString();
      }
    }
    return data;
  });
}

export function writeRecord(db: LocalDatabase, table: SyncTable, id: string, data: JsonObject | null) {
  if (!data) {
    db.prepare(`DELETE FROM "${table}" WHERE id = ?`).run(id);
    return;
  }
  const columns = tableColumns(db, table);
  if (Object.keys(data).some((name) => !columns.some((column) => column.name === name))) throw new Error(`The local ${table} table needs updating before syncing.`);
  const names = columns.filter((column) => Object.hasOwn(data, column.name)).map((column) => column.name);
  if (!names.includes('id') || data.id !== id) throw new Error(`Invalid ${table} record identifier.`);
  const values = names.map((name) => {
    const value = data[name];
    if (typeof value === 'boolean') return Number(value);
    if (value !== null && columns.find((column) => column.name === name)?.type.toUpperCase() === 'DATETIME') {
      const date = new Date(value as string | number);
      if (!Number.isFinite(date.getTime())) throw new Error(`Invalid ${table}.${name} date.`);
      // PrismaBetterSqlite3's default iso8601 mapArg uses +00:00. Matching the
      // exact representation preserves optimistic DateTime equality filters.
      return date.toISOString().replace('Z', '+00:00');
    }
    if (value !== null && typeof value === 'object') throw new Error(`Invalid ${table}.${name} field.`);
    return value;
  });
  const quoted = names.map((name) => `"${name}"`);
  const updates = quoted.filter((name) => name !== '"id"').map((name) => `${name}=excluded.${name}`);
  db.prepare(`INSERT INTO "${table}" (${quoted.join(',')}) VALUES (${names.map(() => '?').join(',')}) ON CONFLICT(id) DO UPDATE SET ${updates.join(',')}`).run(...values);
}
