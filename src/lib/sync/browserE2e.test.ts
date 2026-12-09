import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { build } from 'esbuild';
import { IDBFactory } from 'fake-indexeddb';
import { PGlite } from '@electric-sql/pglite';
import { recordDefaults } from '../offline/defaults';
import type { DeviceRole, JsonObject, SyncRequest, SyncTable } from './protocol';
import { syncTables } from './protocol';
import { syncRecordFields } from './recordFields';
import { stableJson } from './records';
import { SyncStore } from './store';

const origin = 'https://erp.fixture.test';
const user = { userId: 'owner', username: 'fixture-owner', role: 'Super Admin', name: 'Fixture owner' };
type BrowserClient = {
  prepare(role: DeviceRole): Promise<void>; sync(): Promise<void>;
  api(resource: string, method?: string, data?: JsonObject): Promise<Response>;
  tables(): Promise<Record<SyncTable, JsonObject[]>>;
  status(): Promise<{ pendingCount: number; conflictCount: number }>;
};
const compiled = build({ stdin: { contents: `
  import {prepareDevice,syncDevice} from './src/lib/deviceSync';
  import {offlineFetch} from './src/lib/offline/api';
  import {offlineTransaction,getOfflineStatus} from './src/lib/offline/database';
  globalThis.erpClient={
    prepare:role=>prepareDevice(fetch,role,()=>{}),sync:()=>syncDevice(fetch),status:getOfflineStatus,
    tables:()=>offlineTransaction(false,state=>state.tables()),
    api:(resource,method='GET',data)=>offlineFetch(location.origin+'/api/'+resource,
      {method,headers:{'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})},
      async()=>{throw new Error('An offline business action called the network.');})
  };`, resolveDir: process.cwd() }, bundle: true, write: false, platform: 'browser', format: 'iife', logLevel: 'silent' });

test('two browsers on one URL work offline, converge through PostgreSQL and merge dated payments', async () => {
  const pg = new PGlite();
  const store = new SyncStore({ transaction: work => pg.transaction(client => work({ query: (sql, parameters) => client.query(sql, parameters) })) });
  const data = (table: SyncTable, id: string, fields: JsonObject): JsonObject => ({ ...recordDefaults[table], id,
    ...(syncRecordFields[table].createdAt ? { createdAt: '2026-12-01T00:00:00.000Z' } : {}), updatedAt: '2026-12-01T00:00:00.000Z', ...fields });
  const fixtures: [SyncTable, string, JsonObject][] = [
    ['Company', 'company', { name: 'Fixture company' }],
    ['AccountGroup', 'customers', { name: 'Customers' }],
    ['Ledger', 'customer', { name: 'Fixture customer', groupId: 'customers' }],
    ['SaleInvoice', 'legacy-sale', { invoiceNumber: '2', invoiceDate: '01-12-2026', partyName: 'Fixture customer', invoiceAmount: 1000, dueAmount: 1000, paymentsJson: '[]' }],
  ];
  const network: typeof fetch = async (input, init) => {
    const path = new URL(String(input), origin).pathname;
    if (path === '/api/auth/me') return Response.json({ authenticated: true, user });
    assert.equal(path, '/api/sync');
    assert.equal(new Headers(init?.headers).has('authorization'), false, 'Browser sync must not contain the shared server token.');
    if (!init?.body) return Response.json({ configured: true, ...await store.status() });
    return Response.json(await store.exchange(JSON.parse(String(init.body)) as SyncRequest));
  };
  async function browser(): Promise<BrowserClient> {
    const context: Record<string, unknown> = { indexedDB: new IDBFactory(), fetch: network, location: { origin },
      Request, Response, Headers, Blob, URL, URLSearchParams, TextEncoder, TextDecoder, AbortSignal, crypto: webcrypto,
      setTimeout, clearTimeout, structuredClone, console };
    runInNewContext((await compiled).outputFiles[0].text, context);
    return context.erpClient as BrowserClient;
  }
  const json = async (response: Response) => { const body = await response.json(); assert.ok(response.ok, JSON.stringify(body)); return body; };
  try {
    await store.importSnapshot({ importId: 'two-browsers-import-12345', numberFloor: 10,
      records: fixtures.map(([table, id, fields]) => ({ table, id, data: data(table, id, fields) })) });
    const laptop = await browser(); const phone = await browser();
    await laptop.prepare('laptop'); await phone.prepare('phone');
    const challan = await json(await laptop.api('delivery-challans', 'POST', { createOnly: true, requestId: 'challan-browser-laptop-12345',
      challanDate: '02-12-2026', partyName: 'Fixture customer', itemsJson: '{"items":[]}' }));
    assert.equal(challan.challanNumber, '11');
    const sale = await json(await phone.api('sales', 'POST', { createOnly: true, requestId: 'sale-browser-phone-12345', invoiceDate: '02-12-2026',
      partyName: 'Fixture customer', invoiceAmount: 50, taxableValue: 50, autoGenerateChallan: false, itemsJson: '{"items":[]}' }));
    assert.equal(sale.invoiceNumber, '12');
    await json(await laptop.api('ledgers/customer/payments', 'POST', { invoiceId: 'legacy-sale', paymentId: 'receipt-laptop-12345', date: '2026-12-02', amount: 100, mode: 'Cash' }));
    await json(await phone.api('ledgers/customer/payments', 'POST', { invoiceId: 'legacy-sale', paymentId: 'receipt-phone-12345', date: '2026-12-03', amount: 200, mode: 'Cash' }));
    await laptop.sync(); await phone.sync(); await laptop.sync();
    const laptopTables = await laptop.tables(); const phoneTables = await phone.tables();
    const canonical = (tables: Record<SyncTable, JsonObject[]>) => stableJson(Object.fromEntries(syncTables.map(table => [table, [...tables[table]].sort((a, b) => String(a.id).localeCompare(String(b.id)))])));
    assert.equal(canonical(laptopTables), canonical(phoneTables));
    const legacy = laptopTables.SaleInvoice.find(row => row.id === 'legacy-sale')!;
    assert.equal(legacy.paidAmount, 300); assert.equal(legacy.dueAmount, 700);
    assert.deepEqual(JSON.parse(String(legacy.paymentsJson)).map((payment: { date: string }) => payment.date).sort(), ['2026-12-02', '2026-12-03']);
    assert.equal((await laptop.status()).pendingCount, 0); assert.equal((await phone.status()).pendingCount, 0);
    assert.equal((await laptop.status()).conflictCount, 0); assert.equal((await phone.status()).conflictCount, 0);
    assert.equal((await json(await laptop.api('document-number'))).nextNumber, '13');
    assert.equal((await json(await phone.api('document-number'))).nextNumber, '14');
    const extraLaptop = await browser();
    await assert.rejects(extraLaptop.prepare('laptop'), /already paired/);
  } finally { await pg.close(); }
});
