import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { GET as snapshotRoute } from '@/app/api/local-sync/snapshot/route';
import { GET as statusRoute } from '@/app/api/local-sync/route';
import { createSession } from '@/lib/auth';
import { nextDocumentNumber } from '@/lib/documentNumber';
import type { Prisma } from '@/generated/prisma/client';
import { normalizeRecordData } from '@/lib/sync/records';
import type { JsonObject, SyncRecord, SyncRequest, SyncResponse } from '@/lib/sync/protocol';
import { getLocalDevice, withLocalDatabase, type LocalDatabase } from './database';
import { syncLocalDatabase } from './client';
import { getLocalSnapshot, getLocalSyncStatus, resolveLocalConflict } from './replica';

const require = createRequire(import.meta.url);
const workspace = process.cwd();
const schema = readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8');
const sequence = readFileSync(path.join(workspace, 'prisma/migrations/20261121_shared_document_sequence/migration.sql'), 'utf8');
const now = '2026-12-01T10:00:00.000Z';

function fixture() {
  const directory = mkdtempSync(path.join(tmpdir(), 'erp-local-sync-'));
  const Database = require('better-sqlite3') as new (filename: string) => LocalDatabase;
  const db = new Database(path.join(directory, 'dev.db'));
  db.exec(schema);
  db.exec(sequence);
  db.close();
  process.chdir(directory);
}

class Cloud {
  records = new Map<string, SyncRecord>();
  changes: { cursor: number; record: SyncRecord }[] = [];
  requests: SyncRequest[] = [];
  receipts = new Map<string, SyncResponse['results'][number]>();
  beforeResponse?: () => void;

  put(table: SyncRecord['table'], id: string, data: JsonObject | null) {
    const key = `${table}/${id}`;
    const record: SyncRecord = { table, id, revision: (this.records.get(key)?.revision ?? 0) + 1, deleted: data === null, data: data ? normalizeRecordData(table, id, data) : null };
    this.records.set(key, record);
    this.changes.push({ cursor: this.changes.length + 1, record });
    return record;
  }

  fetch: typeof fetch = async (_url, init) => {
    const request = JSON.parse(init?.body as string) as SyncRequest;
    this.requests.push(request);
    const results: SyncResponse['results'] = [];
    for (const operation of request.operations) {
      const receipt = this.receipts.get(operation.operationId);
      if (receipt) { results.push(receipt); continue; }
      const current = this.records.get(`${operation.table}/${operation.entityId}`);
      if (operation.baseRevision !== (current?.revision ?? 0)) {
        results.push({ operationId: operation.operationId, status: 'conflict', record: current!, reason: 'Edited on both devices.' });
      } else {
        results.push({ operationId: operation.operationId, status: 'applied', record: this.put(operation.table, operation.entityId, operation.data) });
      }
      this.receipts.set(operation.operationId, results[results.length - 1]);
    }
    const callback = this.beforeResponse;
    this.beforeResponse = undefined;
    callback?.();
    return Response.json({ version: 1, cursor: this.changes.length, hasMore: false, results, changes: this.changes.filter((entry) => entry.cursor > request.cursor).toReversed() } satisfies SyncResponse);
  };
}

test('local SQLite sync is durable, authenticated, conflict aware, and captures in-flight edits', async () => {
  const previousUrl = process.env.ERP_SYNC_URL;
  const previousToken = process.env.ERP_SYNC_TOKEN;
  delete process.env.ERP_SYNC_URL;
  delete process.env.ERP_SYNC_TOKEN;
  fixture();
  try {
    withLocalDatabase((db) => {
      db.prepare('INSERT INTO Company (id, name, updatedAt) VALUES (?, ?, ?)').run('company', 'Original shop', now);
      db.prepare('INSERT INTO User (id, username, password, name, updatedAt) VALUES (?, ?, ?, ?, ?)').run('private-user', 'private', 'never-upload-this-password', 'Private user', now);
      db.prepare('UPDATE DocumentSequence SET lastNumber = 17').run();
    });
    const initial = getLocalSnapshot();
    assert.equal(initial.pending, 1);
    assert.equal(initial.configured, false);
    assert.equal(initial.role, 'laptop');
    assert.equal(initial.records[0].table, 'Company');
    assert.equal(initial.records[0].data?.createdAt, new Date(initial.records[0].data?.createdAt as string).toISOString());
    assert.equal(JSON.stringify(initial).includes('never-upload-this-password'), false);
    let called = false;
    await syncLocalDatabase(async () => { called = true; throw new Error('Should not upload'); });
    assert.equal(called, false);
    assert.equal((await snapshotRoute(new NextRequest('http://localhost/api/local-sync/snapshot'))).status, 401);
    assert.equal((await statusRoute(new NextRequest('http://localhost/api/local-sync'))).status, 401);
    const session = await createSession({ userId: 'private-user', username: 'private', name: 'Private user', role: 'Admin', rememberMe: true, issuedAt: Date.now() });
    const signed = await snapshotRoute(new NextRequest('http://localhost/api/local-sync/snapshot', { headers: { cookie: `erp_session=${session}` } }));
    assert.equal(signed.status, 200);
    assert.equal((await signed.json()).user.userId, 'private-user');

    process.env.ERP_SYNC_URL = 'https://sync.example.test/api/sync';
    process.env.ERP_SYNC_TOKEN = 'fixture-secret-do-not-expose';
    const cloud = new Cloud();
    let status = await syncLocalDatabase(cloud.fetch);
    assert.equal(status.pending, 0, status.error ?? undefined);
    assert.equal(cloud.requests[0].bootstrap, true);
    assert.equal((cloud.requests[0] as SyncRequest & { numberFloor?: number }).numberFloor, 17);
    assert.equal(cloud.records.size, 1);
    assert.equal(JSON.stringify(status).includes(process.env.ERP_SYNC_TOKEN), false);
    assert.equal(getLocalSnapshot().records[0].revision, 1);

    withLocalDatabase((db) => db.prepare('UPDATE Company SET name = ? WHERE id = ?').run('First local edit', 'company'));
    cloud.beforeResponse = () => withLocalDatabase((db) => db.prepare('UPDATE Company SET name = ? WHERE id = ?').run('Second edit during upload', 'company'));
    status = await syncLocalDatabase(cloud.fetch);
    assert.equal(status.pending, 0, status.error ?? undefined);
    assert.equal(cloud.records.get('Company/company')?.data?.name, 'Second edit during upload');
    assert.equal(cloud.records.get('Company/company')?.revision, 3);
    withLocalDatabase((db) => db.prepare('UPDATE Company SET name = ? WHERE id = ?').run('Temporary value while uploading', 'company'));
    cloud.beforeResponse = () => {
      withLocalDatabase((db) => db.prepare('UPDATE Company SET name = ? WHERE id = ?').run('Second edit during upload', 'company'));
      // A status read can cancel a revert to the previous accepted value.
      getLocalSyncStatus();
    };
    status = await syncLocalDatabase(cloud.fetch);
    assert.equal(status.pending, 0, status.error ?? undefined);
    assert.equal(cloud.records.get('Company/company')?.data?.name, 'Second edit during upload');

    const accepted = cloud.records.get('Company/company')!.data!;
    cloud.put('Company', 'company', { ...accepted, name: 'Phone edit' });
    withLocalDatabase((db) => db.prepare('UPDATE Company SET name = ? WHERE id = ?').run('Laptop edit', 'company'));
    status = await syncLocalDatabase(cloud.fetch);
    assert.equal(status.conflicts.length, 1, status.error ?? undefined);
    assert.equal(getLocalSnapshot().records[0].data?.name, 'Laptop edit');
    resolveLocalConflict('Company', 'company', 'cloud');
    assert.equal(getLocalSnapshot().records[0].data?.name, 'Phone edit');
    assert.equal(getLocalSyncStatus().conflicts.length, 0);

    cloud.put('Company', 'company', { ...cloud.records.get('Company/company')!.data!, name: 'Another phone edit' });
    withLocalDatabase((db) => db.prepare('UPDATE Company SET name = ? WHERE id = ?').run('Keep this laptop edit', 'company'));
    assert.equal((await syncLocalDatabase(cloud.fetch)).conflicts.length, 1);
    resolveLocalConflict('Company', 'company', 'local');
    status = await syncLocalDatabase(cloud.fetch);
    assert.equal(status.pending, 0);
    assert.equal(cloud.records.get('Company/company')?.data?.name, 'Keep this laptop edit');

    // A child and its parent may arrive in either order or on different download pages.
    cloud.put('Ledger', 'phone-ledger', { id: 'phone-ledger', name: 'Phone customer', groupId: 'phone-group', openingBalance: 0, openingBalanceType: 'Dr', closingBalance: 0, closingBalanceType: 'Dr', status: true, useInOtherCompanies: false, createdAt: now, updatedAt: now });
    cloud.put('AccountGroup', 'phone-group', { id: 'phone-group', name: 'Phone accounts', parentGroupId: null, isSystem: false, createdAt: now, updatedAt: now });
    status = await syncLocalDatabase(cloud.fetch);
    assert.equal(status.error, null);
    withLocalDatabase((db) => {
      assert.equal((db.prepare('SELECT name FROM Ledger WHERE id = ?').get('phone-ledger') as { name: string }).name, 'Phone customer');
      assert.equal((db.prepare('SELECT status FROM Ledger WHERE id = ?').get('phone-ledger') as { status: number }).status, 1);
    });

    withLocalDatabase((db) => db.prepare('DELETE FROM Company WHERE id = ?').run('company'));
    status = await syncLocalDatabase(cloud.fetch);
    assert.equal(status.pending, 0);
    assert.equal(cloud.records.get('Company/company')?.deleted, true);
    assert.equal(getLocalSnapshot().records.find((record) => record.id === 'company')?.deleted, true);

    withLocalDatabase((db) => db.prepare('INSERT INTO Company (id, name, updatedAt) VALUES (?, ?, ?)').run('offline', 'Saved offline', now));
    status = await syncLocalDatabase(async () => { throw new Error('network down fixture-secret-do-not-expose'); });
    assert.equal(status.pending, 1);
    assert.match(status.error!, /saved on this laptop/);
    assert.equal(status.error!.includes('fixture-secret'), false);
    status = await syncLocalDatabase(cloud.fetch);
    assert.equal(status.pending, 0);
    assert.equal(cloud.records.get('Company/offline')?.data?.name, 'Saved offline');
    withLocalDatabase((db) => db.prepare('INSERT INTO Company (id, name, updatedAt) VALUES (?, ?, ?)').run('lost-response', 'Committed before connection lost', now));
    status = await syncLocalDatabase(async (url, init) => { await cloud.fetch(url, init); throw new Error('Connection dropped after commit'); });
    assert.equal(status.pending, 1);
    const retriedId = cloud.requests[cloud.requests.length - 1].operations[0].operationId;
    status = await syncLocalDatabase(cloud.fetch);
    assert.equal(status.pending, 0);
    assert.equal(cloud.requests[cloud.requests.length - 1].operations[0].operationId, retriedId);
    assert.equal(cloud.records.get('Company/lost-response')?.revision, 1);
    withLocalDatabase((db) => db.prepare('INSERT INTO SaleInvoice (id, invoiceNumber, invoiceDate, partyName, invoiceAmount, paidAmount, dueAmount, paymentStatus, paymentsJson, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run('overpaid', '1', '01-12-2026', 'Warning customer', 100, 130, 0, 'Paid', JSON.stringify([{ id: 'laptop-receipt', date: '2026-12-01', amount: 80, mode: 'Cash' }, { id: 'phone-receipt', date: '2026-12-01', amount: 50, mode: 'Cash' }]), now));
    assert.equal(getLocalSyncStatus().recordWarnings[0].id, 'overpaid');
    assert.match(getLocalSyncStatus().recordWarnings[0].message, /exceed the invoice total/);
  } finally {
    process.chdir(workspace);
    if (previousUrl === undefined) delete process.env.ERP_SYNC_URL; else process.env.ERP_SYNC_URL = previousUrl;
    if (previousToken === undefined) delete process.env.ERP_SYNC_TOKEN; else process.env.ERP_SYNC_TOKEN = previousToken;
  }
});

test('phone parity, legacy high-water, and imported laptop numbers stay independent', async () => {
  const previousRole = process.env.ERP_DEVICE_ROLE;
  process.env.ERP_DEVICE_ROLE = 'phone';
  fixture();
  try {
    // Metadata initializes once with the pre-existing full history, including odd numbers.
    const Database = require('better-sqlite3') as new (filename: string) => LocalDatabase;
    const raw = new Database(path.join(process.cwd(), 'dev.db'));
    raw.prepare('INSERT INTO SaleInvoice (id, invoiceNumber, invoiceDate, partyName, updatedAt) VALUES (?, ?, ?, ?, ?)').run('legacy', '17', '01-12-2026', 'Legacy', now);
    raw.close();
    assert.equal(getLocalDevice().role, 'phone');
    assert.equal(getLocalDevice().numberFloor, 17);
    const fake = {
      documentSequence: { findUnique: async () => ({ lastNumber: 0 }) },
      saleInvoice: { findMany: async () => [{ invoiceNumber: '17' }, { invoiceNumber: '999' }, { invoiceNumber: 'DC-1006' }] },
      deliveryChallan: { findMany: async () => [] },
    } as unknown as Prisma.TransactionClient;
    assert.equal(await nextDocumentNumber(fake), '18');
    fake.documentSequence.findUnique = (async () => ({ id: 'sales-challan', lastNumber: 20 })) as unknown as typeof fake.documentSequence.findUnique;
    assert.equal(await nextDocumentNumber(fake), '22');
  } finally {
    process.chdir(workspace);
    if (previousRole === undefined) delete process.env.ERP_DEVICE_ROLE; else process.env.ERP_DEVICE_ROLE = previousRole;
  }
});
