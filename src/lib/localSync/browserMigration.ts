import { createHash } from 'node:crypto';
import { normalizeRecordData, stableJson } from '../sync/records';
import { syncTables } from '../sync/protocol';
import type { SnapshotImport } from '../sync/store';
import { numericNumber, readTable, type LocalDatabase } from './database';

/** Read a consistent SQLite backup. Local users and session credentials are never imported. */
export function browserMigrationSnapshot(db: LocalDatabase, importId: string): SnapshotImport {
  const records = syncTables.flatMap(table => readTable(db, table).map(data => ({
    table, id: String(data.id), data: normalizeRecordData(table, String(data.id), data),
  })));
  const exists = (table: string) => Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table));
  const sequence = exists('DocumentSequence')
    ? db.prepare('SELECT lastNumber FROM DocumentSequence WHERE id=?').get('sales-challan') as { lastNumber: number } | undefined : undefined;
  const device = exists('_erp_device')
    ? db.prepare('SELECT numberFloor FROM _erp_device WHERE id=1').get() as { numberFloor: number } | undefined : undefined;
  const numberFloor = Math.max(sequence?.lastNumber || 0, device?.numberFloor || 0, ...records.map(record =>
    numericNumber(record.table === 'SaleInvoice' ? record.data.invoiceNumber : record.table === 'DeliveryChallan' ? record.data.challanNumber : undefined)));
  return { importId, numberFloor, records };
}

export function browserSnapshotFingerprint(snapshot: SnapshotImport) {
  return createHash('sha256').update(stableJson({ records: snapshot.records, numberFloor: snapshot.numberFloor })).digest('hex');
}
