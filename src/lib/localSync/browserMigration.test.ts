import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { browserMigrationSnapshot, browserSnapshotFingerprint } from './browserMigration';
import type { LocalDatabase } from './database';
import { parseSyncRequest } from '../sync/validation';

test('browser migration reads all business tables, excludes users and keeps the legacy sequence floor', () => {
  const Database = createRequire(import.meta.url)('better-sqlite3') as new (filename: string) => LocalDatabase;
  const db = new Database(':memory:');
  try {
    db.exec(readFileSync('prisma/schema.sql', 'utf8'));
    const now = '2026-12-01T00:00:00.000Z';
    db.prepare('INSERT INTO Company (id,name,updatedAt) VALUES (?,?,?)').run('company', 'Existing fixture', now);
    db.prepare('INSERT INTO SaleInvoice (id,invoiceNumber,invoiceDate,updatedAt) VALUES (?,?,?,?)').run('sale', '2', '01-12-2026', now);
    db.prepare('INSERT INTO User (id,username,password,updatedAt) VALUES (?,?,?,?)').run('private-user', 'private', 'not-for-the-cloud', now);
    db.prepare('INSERT INTO DocumentSequence (id,lastNumber) VALUES (?,?)').run('sales-challan', 200);
    const snapshot = browserMigrationSnapshot(db, 'import-fixture-12345');
    assert.equal(snapshot.records.length, 2);
    assert.equal(snapshot.numberFloor, 200);
    assert.equal(snapshot.records.find(record => record.table === 'SaleInvoice')?.data.invoiceNumber, '2');
    assert.equal(JSON.stringify(snapshot).includes('not-for-the-cloud'), false);
    const original = browserSnapshotFingerprint(snapshot);
    assert.equal(browserSnapshotFingerprint(browserMigrationSnapshot(db, 'different-import-id')), original);
    db.prepare('UPDATE Company SET name=?').run('Changed fixture');
    assert.notEqual(browserSnapshotFingerprint(browserMigrationSnapshot(db, 'import-fixture-12345')), original);
    assert.doesNotThrow(() => parseSyncRequest({ version: 1, role: 'laptop', deviceId: 'snapshot-fixture', cursor: 0, bootstrap: true,
      numberFloor: snapshot.numberFloor, operations: snapshot.records.map((record, index) => ({ operationId: `fixture-${index}`, table: record.table,
        entityId: record.id, baseRevision: 0, kind: 'put', data: record.data })) }));
  } finally { db.close(); }
});
