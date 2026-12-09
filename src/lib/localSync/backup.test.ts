import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { exportDatabaseToJson, importDatabaseFromJson, createDatabaseFileSnapshot, type DatabaseBackup } from '@/lib/backup';
import { canonicalData, getLocalDevice, withLocalDatabase, type LocalDatabase } from './database';
import { nextDocumentNumber } from '@/lib/documentNumber';
import { syncLocalDatabase } from './client';
import { normalizeRecordData, stableJson } from '@/lib/sync/records';
import { syncTables, type SyncRequest, type SyncResponse } from '@/lib/sync/protocol';
import type { Prisma } from '@/generated/prisma/client';

const require = createRequire(import.meta.url);
const workspace = process.cwd();
const now = '2026-12-01T10:00:00.000Z';
const Database = require('better-sqlite3') as new (filename: string) => LocalDatabase;

function fixture(seed: boolean) {
  const directory = mkdtempSync(path.join(tmpdir(), 'erp-backup-'));
  const raw = new Database(path.join(directory, 'dev.db'));
  raw.exec(readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8'));
  raw.exec(readFileSync(path.join(workspace, 'prisma/migrations/20261121_shared_document_sequence/migration.sql'), 'utf8'));
  raw.close();
  process.chdir(directory);
  if (seed) withLocalDatabase((db) => {
    for (const table of syncTables) {
      const columns = db.prepare(`PRAGMA table_info("${table}")`).all() as { name: string; type: string; notnull: number; dflt_value: string | null }[];
      const values: Record<string, string | number> = { id: `${table}-id` };
      for (const column of columns) {
        if (!column.notnull || column.dflt_value !== null || column.name === 'id') continue;
        values[column.name] = column.type === 'DATETIME' ? now : column.type === 'TEXT' ? `${table}-${column.name}` : 0;
      }
      if (table === 'Ledger') values.groupId = 'AccountGroup-id';
      if (table === 'Item') { values.groupId = 'ItemGroup-id'; values.primaryUomId = 'UnitOfMeasurement-id'; }
      if (table === 'SaleInvoice') { values.invoiceNumber = '1'; values.invoiceDate = '01-12-2026'; }
      if (table === 'DeliveryChallan') { values.challanNumber = '1'; values.challanDate = '01-12-2026'; }
      db.prepare(`INSERT INTO "${table}" (${Object.keys(values).map((key) => `"${key}"`).join(',')}) VALUES (${Object.keys(values).map(() => '?').join(',')})`).run(...Object.values(values));
    }
    db.prepare('INSERT INTO User (id, username, password, name, updatedAt) VALUES (?, ?, ?, ?, ?)').run('user', 'private', 'local-password', 'Local user', now);
  });
  return directory;
}

function refreshChecksum(backup: DatabaseBackup) {
  const payload = { version: backup.version, timestamp: backup.timestamp, tables: backup.tables, localSync: backup.localSync };
  backup.checksum = createHash('sha256').update(stableJson(payload)).digest('hex');
}

const fakeNumberClient = {
  documentSequence: { findUnique: async () => withLocalDatabase((db) => db.prepare('SELECT * FROM DocumentSequence WHERE id = ?').get('sales-challan')) },
  saleInvoice: { findMany: async () => withLocalDatabase((db) => db.prepare('SELECT invoiceNumber FROM SaleInvoice').all()) },
  deliveryChallan: { findMany: async () => withLocalDatabase((db) => db.prepare('SELECT challanNumber FROM DeliveryChallan').all()) },
} as unknown as Prisma.TransactionClient;

test('complete backups restore atomically, retain high-water and include committed WAL pages', async () => {
  const previousRole = process.env.ERP_DEVICE_ROLE;
  process.env.ERP_DEVICE_ROLE = 'laptop';
  const directory = fixture(true);
  try {
    const backup = await exportDatabaseToJson();
    assert.equal(Object.keys(backup.tables).length, 18);
    assert.equal(backup.localSync.replicas.length, 17);
    assert.equal(backup.localSync.outbox.length, 17);
    assert.equal(backup.tables.deliveryChallans.length, 1);
    assert.equal(backup.tables.purchases.length, 1);
    assert.equal(JSON.stringify(backup).includes('local-password'), false);
    assert.equal(backup.localSync.device.deviceId, getLocalDevice().deviceId);
    withLocalDatabase((db) => {
      db.prepare('UPDATE DocumentSequence SET lastNumber = 21').run();
      db.prepare('UPDATE Company SET name = ?').run('Changed since backup');
    });
    await importDatabaseFromJson(backup);
    assert.equal(await nextDocumentNumber(fakeNumberClient), '23');
    withLocalDatabase((db) => {
      assert.equal((db.prepare('SELECT name FROM Company').get() as { name: string }).name, backup.tables.company[0].name);
      assert.equal((db.prepare('SELECT password FROM User').get() as { password: string }).password, 'local-password');
    });
    const corrupt = structuredClone(backup);
    corrupt.tables.company[0].name = 'Unexpected change';
    await assert.rejects(importDatabaseFromJson(corrupt), /checksum/);
    const invalid = structuredClone(await exportDatabaseToJson());
    invalid.tables.items[0].primaryUomId = 'missing-unit';
    const serialized = canonicalData(normalizeRecordData('Item', 'Item-id', invalid.tables.items[0]));
    invalid.localSync.replicas.find((entry) => entry.tableName === 'Item')!.localData = serialized;
    invalid.localSync.outbox.find((entry) => entry.tableName === 'Item')!.data = serialized;
    refreshChecksum(invalid);
    await assert.rejects(importDatabaseFromJson(invalid), /FOREIGN KEY/);
    assert.equal((await exportDatabaseToJson()).tables.items[0].primaryUomId, 'UnitOfMeasurement-id');
    assert.equal(await nextDocumentNumber(fakeNumberClient), '23');

    const writer = new Database(path.join(directory, 'dev.db'));
    writer.exec('PRAGMA journal_mode = WAL');
    writer.prepare('UPDATE Company SET name = ?').run('Committed in WAL');
    const filename = await createDatabaseFileSnapshot('wal_test');
    const snapshot = new Database(path.join(directory, 'backups', filename));
    assert.equal((snapshot.prepare('SELECT name FROM Company').get() as { name: string }).name, 'Committed in WAL');
    assert.equal((snapshot.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check, 'ok');
    assert.equal((snapshot.prepare('SELECT deviceId FROM _erp_device').get() as { deviceId: string }).deviceId, backup.localSync.device.deviceId);
    snapshot.close();
    writer.close();
  } finally {
    process.chdir(workspace);
    if (previousRole === undefined) delete process.env.ERP_DEVICE_ROLE; else process.env.ERP_DEVICE_ROLE = previousRole;
  }
});

test('paired recovery requires sync and learns numbers created then deleted after its backup', async () => {
  const previousRole = process.env.ERP_DEVICE_ROLE;
  const previousUrl = process.env.ERP_SYNC_URL;
  const previousToken = process.env.ERP_SYNC_TOKEN;
  process.env.ERP_DEVICE_ROLE = 'laptop';
  fixture(true);
  try {
    await exportDatabaseToJson();
    withLocalDatabase((db) => {
      db.prepare('UPDATE _erp_replica SET revision = 1, serverData = localData').run();
      db.prepare('DELETE FROM _erp_outbox').run();
      db.prepare('UPDATE _erp_device SET cursor = 5').run();
    });
    const paired = await exportDatabaseToJson();
    withLocalDatabase((db) => db.prepare('UPDATE _erp_device SET cursor = 6').run());
    await assert.rejects(importDatabaseFromJson(paired), /older than records already synced/);
    fixture(false);
    await importDatabaseFromJson(paired);
    assert.equal(getLocalDevice().deviceId, paired.localSync.device.deviceId);
    assert.equal(getLocalDevice().restorePending, 1);
    await assert.rejects(nextDocumentNumber(fakeNumberClient), /Sync this restored laptop/);
    process.env.ERP_SYNC_URL = 'https://fixture.example.test/api/sync';
    process.env.ERP_SYNC_TOKEN = 'fixture-only-token';
    const history = normalizeRecordData('SaleInvoice', 'deleted-history', { ...paired.tables.sales[0], id: 'deleted-history', invoiceNumber: '101' });
    const status = await syncLocalDatabase(async (_url, init) => {
      const request = JSON.parse(init?.body as string) as SyncRequest;
      assert.equal(request.cursor, 5);
      assert.equal(request.operations.length, 0);
      return Response.json({ version: 1, cursor: 7, hasMore: false, results: [], changes: [
        { cursor: 6, record: { table: 'SaleInvoice', id: 'deleted-history', revision: 1, deleted: false, data: history } },
        { cursor: 7, record: { table: 'SaleInvoice', id: 'deleted-history', revision: 2, deleted: true, data: null } },
      ] } satisfies SyncResponse);
    });
    assert.equal(status.error, null);
    assert.equal(getLocalDevice().restorePending, 0);
    assert.equal(await nextDocumentNumber(fakeNumberClient), '103');
    withLocalDatabase((db) => assert.equal(db.prepare('SELECT id FROM SaleInvoice WHERE id = ?').get('deleted-history'), undefined));
    withLocalDatabase((db) => db.prepare('UPDATE _erp_device SET restorePending = 1').run());
    await syncLocalDatabase(async () => Response.json({ version: 1, cursor: 7, numberFloor: 301, hasMore: false, results: [], changes: [] } satisfies SyncResponse & { numberFloor: number }));
    assert.equal(await nextDocumentNumber(fakeNumberClient), '303');
  } finally {
    process.chdir(workspace);
    if (previousRole === undefined) delete process.env.ERP_DEVICE_ROLE; else process.env.ERP_DEVICE_ROLE = previousRole;
    if (previousUrl === undefined) delete process.env.ERP_SYNC_URL; else process.env.ERP_SYNC_URL = previousUrl;
    if (previousToken === undefined) delete process.env.ERP_SYNC_TOKEN; else process.env.ERP_SYNC_TOKEN = previousToken;
  }
});
