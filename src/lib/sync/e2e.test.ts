import { newSaleRequestId } from '@/lib/saleSave';
import { createSession } from '@/lib/auth';
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { POST as saveLaptopSale } from '../../app/api/sales/route';
import { POST as saveLaptopChallan } from '../../app/api/delivery-challans/route';
import { POST as recordLaptopPayment } from '../../app/api/ledgers/[id]/payments/route';
import prisma from '../prisma';
import { preparePhone, syncPhone } from '../deviceSync';
import { syncLocalDatabase } from '../localSync/client';
import { withLocalDatabase, writeRecord, type LocalDatabase } from '../localSync/database';
import { getLocalSnapshot, getLocalSyncStatus } from '../localSync/replica';
import { offlineFetch, getOfflineStatus, resetOfflineDatabase } from '../offline';
import { offlineTransaction } from '../offline/database';
import { recordDefaults } from '../offline/defaults';
import type { JsonObject, SyncRecord, SyncRequest, SyncTable } from './protocol';
import { stableJson, SyncValidationError } from './records';
import { SyncConflictError, SyncStore, type SyncDatabase } from './store';

const require = createRequire(import.meta.url);
const now = '2026-12-01T08:00:00.000Z';
let laptopCookie = '';
const user = { userId: 'fixture-user', username: 'fixture', name: 'Fixture operator', role: 'Super Admin' };
const partyName = 'Fixture customer';
const lines = JSON.stringify({ items: [{ itemId: 'nails', itemName: 'Nails', quantity: 2, uom: 'KG', unitPrice: 500, total: 1000 }] });

function fixtureRecord(table: SyncTable, id: string, fields: JsonObject): JsonObject {
  return { ...recordDefaults[table], id, createdAt: now, updatedAt: now, ...fields };
}

function bill(fields: JsonObject = {}): JsonObject {
  return { createOnly: true, requestId: newSaleRequestId(), invoiceDate: '29-11-2026', partyName, taxableValue: 1000, invoiceAmount: 1000,
    paidAmount: 0, dueAmount: 1000, paymentStatus: 'Unpaid', autoGenerateChallan: false,
    invoiceTime: '29-11-2026 10:00:00 AM IST', itemsJson: lines, ...fields };
}

function challan(requestId: string): JsonObject {
  return { createOnly: true, requestId, challanDate: '30-11-2026', partyName, status: 'Dispatched', itemsJson: lines };
}

async function responseBody(response: Response): Promise<JsonObject> {
  const body = await response.json() as JsonObject;
  assert.equal(response.ok, true, JSON.stringify(body));
  return body;
}

async function laptopPost(resource: 'sales' | 'delivery-challans', body: JsonObject) {
  const request = new NextRequest(`http://localhost/api/${resource}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: laptopCookie }, body: JSON.stringify(body) });
  return responseBody(await (resource === 'sales' ? saveLaptopSale(request) : saveLaptopChallan(request)));
}

const unreachable: typeof fetch = async () => { throw new Error('A phone business operation tried to access the network.'); };
async function phoneApi(resource: string, method = 'GET', body?: JsonObject) {
  return offlineFetch(`http://localhost/api/${resource}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }, unreachable);
}

test('real PostgreSQL sync, SQLite laptop routes, and phone IndexedDB converge through one offline workflow', async (t) => {
  const workspace = process.cwd();
  const variables = ['ERP_SYNC_URL', 'ERP_SYNC_TOKEN', 'ERP_DEVICE_ROLE', 'ERP_SERVER_MODE'] as const;
  const original = Object.fromEntries(variables.map((key) => [key, process.env[key]]));
  const directory = mkdtempSync(path.join(tmpdir(), 'erp-sync-e2e-'));
  const Database = require('better-sqlite3') as new (file: string) => LocalDatabase;
  const sqlite = new Database(path.join(directory, 'dev.db'));
  sqlite.exec(readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8'));
  sqlite.exec(readFileSync(path.join(workspace, 'prisma/migrations/20261121_shared_document_sequence/migration.sql'), 'utf8'));
  sqlite.close();
  const postgres = new PGlite();
  const adapter: SyncDatabase = { transaction: (callback) => postgres.transaction((client) => callback({ query: (sql, parameters) => client.query(sql, parameters) })) };
  const cloud = new SyncStore(adapter);
  const requests: SyncRequest[] = [];
  const cloudErrors: string[] = [];
  let dropNextPhoneUpload = false;
  let dropped: SyncRequest | undefined;
  const network: typeof fetch = async (input, init) => {
    const url = new URL(String(input), 'https://sync.example.test');
    if (url.pathname === '/api/auth/me') return Response.json({ user });
    assert.equal(url.pathname, '/api/sync');
    if (!init?.body) return Response.json({ configured: true, ...await cloud.status() });
    const request = JSON.parse(String(init.body)) as SyncRequest;
    requests.push(structuredClone(request));
    const authorization = new Headers(init.headers).get('authorization');
    assert.equal(authorization, request.role === 'laptop' ? 'Bearer fixture-cloud-token' : null);
    try {
      const response = await cloud.exchange(request);
      if (dropNextPhoneUpload && request.role === 'phone' && request.operations.length) {
        dropNextPhoneUpload = false;
        dropped = structuredClone(request);
        throw new Error('Connection lost after the cloud committed the phone upload.');
      }
      return Response.json(response);
    } catch (error) {
      if (!(error instanceof SyncValidationError) && !(error instanceof SyncConflictError)) throw error;
      cloudErrors.push(error.message);
      return Response.json({ error: error.message }, { status: error instanceof SyncValidationError ? 400 : 409 });
    }
  };
  async function laptopSync() {
    const status = await syncLocalDatabase(network);
    assert.equal(status.error, null, cloudErrors.join('; ') || status.error || undefined);
    assert.equal(status.pending, 0);
    assert.equal(status.conflicts.length, 0);
    return status;
  }
  function sorted(records: SyncRecord[]) { return records.sort((a, b) => `${a.table}/${a.id}`.localeCompare(`${b.table}/${b.id}`)); }
  async function assertConverged() {
    const rows = await postgres.query<{ table_name: SyncTable; entity_id: string; revision: number; deleted: boolean; data: JsonObject | null; warning: string | null }>(
      'SELECT table_name, entity_id, revision, deleted, data, warning FROM erp_sync_records'
    );
    const expected = sorted(rows.rows.map((row) => ({ table: row.table_name, id: row.entity_id, revision: row.revision,
      deleted: row.deleted, data: row.data, ...(row.warning ? { warning: row.warning } : {}) })));
    const phone = await offlineTransaction(false, (state) => sorted([...state.records.values()].map(({ table, id, revision, deleted, data, warning }) => ({ table, id, revision, deleted, data, ...(warning ? { warning } : {}) }))));
    assert.equal(stableJson(sorted(getLocalSnapshot().records)), stableJson(expected), 'SQLite and PostgreSQL snapshots differ');
    assert.equal(stableJson(phone), stableJson(expected), 'IndexedDB and PostgreSQL snapshots differ');
    assert.equal((await getOfflineStatus()).pendingCount, 0);
    assert.equal((await getOfflineStatus()).conflictCount, 0);
    return expected;
  }
  let laptopSale: JsonObject;
  let laptopDispatch: JsonObject;
  let phoneDispatch: JsonObject;
  let phoneItem: JsonObject;
  try {
    process.chdir(directory);
    process.env.ERP_DEVICE_ROLE = 'laptop';
    process.env.ERP_SERVER_MODE = 'laptop';
    process.env.ERP_SYNC_URL = 'https://sync.example.test/api/sync';
    process.env.ERP_SYNC_TOKEN = 'fixture-cloud-token';
    await resetOfflineDatabase();
    withLocalDatabase((db) => db.transaction(() => {
      for (const [table, id, fields] of [
        ['Company', 'company', { name: 'Fixture shop' }],
        ['Company', 'retired-company', { name: 'Retired fixture shop' }],
        ['AccountGroup', 'customers', { name: 'Customers' }],
        ['Ledger', 'customer', { name: partyName, groupId: 'customers' }],
        ['ItemGroup', 'hardware', { name: 'Hardware' }],
        ['UnitOfMeasurement', 'kg', { name: 'Kilograms', uqc: 'KGS' }],
        ['Item', 'nails', { name: 'Nails', groupId: 'hardware', primaryUomId: 'kg', secondaryUom: 'GRAMS', conversionRate: 1000, hsnCode: '7317' }],
      ] as [SyncTable, string, JsonObject][]) writeRecord(db, table, id, fixtureRecord(table, id, fields));
      db.prepare('INSERT INTO User (id, username, password, name, updatedAt) VALUES (?, ?, ?, ?, ?)').run('private-user', 'private', 'fixture-password-never-upload', 'Private local user', now);
    }).immediate());
    laptopCookie = `erp_session=${await createSession({ userId: 'private-user', username: 'private', name: 'Private local user', role: 'Super Admin', rememberMe: true, issuedAt: Date.now() })}`;

    await t.test('the laptop bootstraps accepted records and the phone downloads matching IDs and revisions', async () => {
      laptopSale = await laptopPost('sales', bill());
      laptopDispatch = await laptopPost('delivery-challans', challan('challan-e2e-laptop-first'));
      assert.equal(Number(laptopSale.invoiceNumber) % 2, 1);
      assert.equal(Number(laptopDispatch.challanNumber) % 2, 1);
      await laptopSync();
      assert.equal(requests[0].bootstrap, true);
      assert.equal(JSON.stringify(requests).includes('fixture-password-never-upload'), false);
      await preparePhone(network, () => {});
      assert.equal((await getOfflineStatus()).ready, true);
      const downloaded = await offlineTransaction(false, (state) => state.get('SaleInvoice', String(laptopSale.id)));
      assert.equal(downloaded?.revision, 1);
      assert.equal(downloaded?.data?.invoiceDate, '29-11-2026');
      await assertConverged();
    });

    await t.test('both devices create independently; a phone converts an odd challan and the laptop converts an even challan', async () => {
      const phoneSale = await responseBody(await phoneApi('sales', 'POST', bill()));
      phoneDispatch = await responseBody(await phoneApi('delivery-challans', 'POST', challan('challan-e2e-phone-first')));
      phoneItem = await responseBody(await phoneApi('items', 'POST', { name: 'Offline tape', groupId: 'hardware', primaryUomId: 'kg', secondaryUom: 'GRAMS' }));
      assert.equal(Number(phoneSale.invoiceNumber) % 2, 0);
      assert.equal(Number(phoneDispatch.challanNumber) % 2, 0);
      const otherLaptopSale = await laptopPost('sales', bill());
      assert.equal(Number(otherLaptopSale.invoiceNumber) % 2, 1);
      assert.notEqual(otherLaptopSale.invoiceNumber, phoneSale.invoiceNumber);
      const phoneConversion = await responseBody(await phoneApi('sales', 'POST', bill({ fromChallanNumber: laptopDispatch.challanNumber })));
      assert.equal(phoneConversion.invoiceNumber, laptopDispatch.challanNumber);
      await syncPhone(network);
      await laptopSync();
      await syncPhone(network);
      const laptopConversion = await laptopPost('sales', bill({ fromChallanNumber: phoneDispatch.challanNumber }));
      assert.equal(laptopConversion.invoiceNumber, phoneDispatch.challanNumber);
      await laptopSync();
      await syncPhone(network);
      const all = await assertConverged();
      for (const source of [laptopDispatch, phoneDispatch]) {
        const record = all.find((entry) => entry.table === 'DeliveryChallan' && entry.id === source.id)!;
        assert.equal(record.data?.billingStatus, 'Billed');
        assert.equal(record.data?.invoiceNumber, source.challanNumber);
        assert.equal(record.data?.challanDate, '30-11-2026');
      }
    });

    await t.test('concurrent dated receipts merge and a lost response retries the same upload without duplicates', async () => {
      const laptopReceipt = { invoiceId: laptopSale.id, paymentId: 'fixture-laptop-receipt', date: '2026-12-01', amount: 600, mode: 'Cash' };
      const localPayment = await recordLaptopPayment(new NextRequest('http://localhost/api/ledgers/customer/payments', {
        method: 'POST', headers: { 'content-type': 'application/json', cookie: laptopCookie }, body: JSON.stringify(laptopReceipt),
      }), { params: Promise.resolve({ id: 'customer' }) });
      await responseBody(localPayment);
      const phoneReceipt = { invoiceId: laptopSale.id, paymentId: 'fixture-phone-receipt', date: '2026-12-02', amount: 500, mode: 'UPI' };
      await responseBody(await phoneApi('ledgers/customer/payments', 'POST', phoneReceipt));
      await responseBody(await phoneApi('ledgers/customer/payments', 'POST', phoneReceipt));
      await laptopSync();
      dropNextPhoneUpload = true;
      await assert.rejects(syncPhone(network), /lost after the cloud committed/);
      assert.equal((await getOfflineStatus()).pendingCount, 1);
      const committed = await postgres.query<{ cursor: number; receipts: number }>('SELECT cursor::int, (SELECT COUNT(*)::int FROM erp_sync_operations) AS receipts FROM erp_sync_state WHERE id = 1');
      const firstRetryIndex = requests.length;
      await syncPhone(network);
      assert.deepEqual(requests[firstRetryIndex].operations, dropped!.operations);
      const retried = await postgres.query<{ cursor: number; receipts: number }>('SELECT cursor::int, (SELECT COUNT(*)::int FROM erp_sync_operations) AS receipts FROM erp_sync_state WHERE id = 1');
      assert.deepEqual(retried.rows, committed.rows, 'A retry must not add another operation receipt or record revision');
      await laptopSync();
      const invoice = (await assertConverged()).find((entry) => entry.table === 'SaleInvoice' && entry.id === laptopSale.id)!;
      const payments = JSON.parse(String(invoice.data!.paymentsJson)) as { id: string; date: string; amount: number }[];
      assert.deepEqual(payments.map((entry) => entry.id).sort(), ['fixture-laptop-receipt', 'fixture-phone-receipt']);
      assert.deepEqual(payments.map((entry) => entry.date).sort(), ['2026-12-01', '2026-12-02']);
      assert.equal(invoice.data?.paidAmount, 1100);
      assert.equal(invoice.data?.invoiceDate, '29-11-2026');
      assert.match(invoice.warning!, /exceed/);
      assert.equal(getLocalSyncStatus().recordWarnings.length, 1);
      assert.equal((await getOfflineStatus()).recordWarnings.length, 1);
    });

    await t.test('deletions from either device become matching tombstones without being recreated', async () => {
      await responseBody(await phoneApi(`items/${phoneItem.id}`, 'DELETE'));
      withLocalDatabase((db) => db.prepare('DELETE FROM Company WHERE id = ?').run('retired-company'));
      await syncPhone(network);
      await laptopSync();
      await syncPhone(network);
      await laptopSync();
      const all = await assertConverged();
      assert.equal(all.find((entry) => entry.table === 'Item' && entry.id === phoneItem.id)?.deleted, true);
      assert.equal(all.find((entry) => entry.table === 'Company' && entry.id === 'retired-company')?.deleted, true);
      assert.equal((await phoneApi(`items/${phoneItem.id}`)).status, 404);
      assert.equal(cloudErrors.length, 0, cloudErrors.join('; '));
      assert.equal((await cloud.status()).devices.length, 2);
    });
  } finally {
    await prisma.$disconnect();
    await resetOfflineDatabase();
    await postgres.close();
    process.chdir(workspace);
    for (const key of variables) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
});
