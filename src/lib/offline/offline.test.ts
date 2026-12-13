import { newSaleRequestId } from '@/lib/saleSave';
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { offlineFetch, applySyncResponse, configureOfflineDevice, getOfflineStatus, getPendingOperations,
  listOfflineConflicts, releasePendingOperations, resetOfflineDatabase, resolveOfflineConflict, seedOfflineDatabase, setOfflineUser } from './index';
import { offlineTransaction } from './database';
import { recordDefaults } from './defaults';
import type { JsonObject, SyncOperation, SyncRecord, SyncResponse, SyncTable } from '../sync/protocol';
import { reportRoutes } from '../pwaRoutes';
import { reportFromTables } from './reports';
import { fetchPdf } from '../pdfDownload';

const unreachable: typeof fetch = async () => { throw new Error('Network was called during a local operation.'); };
const user = { userId: 'operator', username: 'test', role: 'Super Admin', name: 'Offline Operator' };
function record(table: SyncTable, id: string, fields: JsonObject = {}, revision = 1): SyncRecord {
  return { table, id, revision, deleted: false, data: { ...recordDefaults[table], id, ...fields, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' } };
}
async function setup(role: 'phone' | 'laptop' = 'phone') {
  await configureOfflineDevice({ deviceId: 'device-test-123', role });
  await seedOfflineDatabase({ records: [record('AccountGroup', 'customers', { name: 'Customers' }),
    record('ItemGroup', 'hardware', { name: 'Hardware' }), record('UnitOfMeasurement', 'pcs', { name: 'Pieces', uqc: 'PCS' }),
    record('Ledger', 'customer', { name: 'Altaf Bhai', groupId: 'customers' })], user });
}
function api(path: string, method = 'GET', data?: JsonObject) {
  return offlineFetch(`http://localhost/api/${path}`, { method, headers: { 'Content-Type': 'application/json' }, ...(data ? { body: JSON.stringify(data) } : {}) }, unreachable);
}
async function post(path: string, data: JsonObject) {
  const response = await api(path, 'POST', data);
  const body = await response.json();
  assert.ok(response.ok, JSON.stringify(body));
  return body as JsonObject;
}
const draft = (requestId: string): JsonObject => ({ requestId, createOnly: true, challanDate: '01-12-2026', partyName: 'Altaf Bhai', status: 'Dispatched', itemsJson: '{"items":[{"itemName":"Nails","quantity":2,"uom":"KG"}]}' });
const invoice = (fields: JsonObject = {}): JsonObject => ({ createOnly: true, requestId: newSaleRequestId(), invoiceDate: '01-12-2026', partyName: 'Altaf Bhai', taxableValue: 100, invoiceAmount: 100, autoGenerateChallan: false, itemsJson: '{"items":[{"itemName":"Nails","quantity":2,"uom":"KG","total":100}]}', ...fields });
function acknowledgement(operations: SyncOperation[], revision = 1): SyncResponse {
  return { version: 1, cursor: revision, hasMore: false, results: operations.map(operation => ({ operationId: operation.operationId, status: 'applied', record: {
    table: operation.table, id: operation.entityId, revision, deleted: operation.kind === 'delete', data: operation.data } })), changes: [] };
}

beforeEach(async () => { await resetOfflineDatabase(); });

test('phone allocates even numbers atomically across sales and challans, conversion retains number', async () => {
  await setup();
  const challan = await post('delivery-challans', draft('challan-first-test-12345'));
  assert.equal(challan.challanNumber, '2');
  const bill = await post('sales', invoice());
  assert.equal(bill.invoiceNumber, '4');
  const conversion = invoice({ fromChallanNumber: '2', invoiceDate: '09-12-2026' });
  const converted = await post('sales', conversion);
  assert.equal(converted.invoiceNumber, '2');
  assert.equal(converted.invoiceDate, '01-12-2026');
  assert.equal((await post('sales', conversion)).id, converted.id);
  const saved = (await (await api('delivery-challans?id=' + challan.id)).json())[0];
  assert.equal(saved.billingStatus, 'Billed');
  assert.equal(saved.invoiceNumber, '2');
  assert.equal(saved.challanDate, '01-12-2026');
  assert.equal(saved.itemsJson, challan.itemsJson);
  const numbers = await Promise.all(Array.from({ length: 8 }, (_, index) => post('delivery-challans', draft(`challan-parallel-${index}-12345678`))));
  assert.deepEqual(numbers.map(row => Number(row.challanNumber)).sort((a, b) => a - b), [6, 8, 10, 12, 14, 16, 18, 20]);
  assert.equal(new Set(numbers.map(row => row.id)).size, 8);
});

test('stable challan create IDs make retries idempotent and later edits preserve the number', async () => {
  await setup();
  const body = draft('challan-idempotent-12345');
  const first = await post('delivery-challans', body);
  const retry = await post('delivery-challans', body);
  assert.equal(first.id, retry.id);
  assert.equal((await getOfflineStatus()).pendingCount, 1);
  const changed = await api('delivery-challans', 'PATCH', { ...first, challanDate: '30-11-2026' });
  assert.equal(changed.status, 200);
  const updated = await changed.json();
  assert.equal(updated.challanNumber, first.challanNumber);
  assert.equal(updated.challanDate, '30-11-2026');
  const next = await post('delivery-challans', draft('challan-second-create-12345'));
  assert.equal(next.challanNumber, '4');
});

test('failed invoice save rolls back both business records and the outbox', async () => {
  await setup();
  const result = await api('sales', 'POST', invoice({ autoGenerateChallan: true, itemsJson: 'invalid JSON' }));
  assert.equal(result.status, 400);
  assert.equal((await (await api('sales')).json()).length, 0);
  assert.equal((await getOfflineStatus()).pendingCount, 0);
  assert.equal((await (await api('document-number')).json()).nextNumber, '2');
});

test('multiple dated ledger payments appear on the sales invoice, statement, and PDF without networking', async () => {
  await setup();
  const sale = await post('sales', invoice({ partyName: 'altaf BHAI', paidAmount: 20, paymentDate: '2026-11-30', paymentMode: 'Cash',
    itemsJson: JSON.stringify({ items: [{ itemName: 'Nails', quantity: 2, total: 70 }], additionalCharges: [
      { ledgerId: 'Freight', amount: 20 }, { ledgerId: 'Packing', amount: 10 }, { ledgerId: 'Unused Charge', amount: 0 },
    ] }) }));
  assert.equal((await api('ledgers', 'POST', { name: 'ALTAF BHAI ', groupId: 'customers' })).status, 409);
  for (const entry of [{ id: 'receipt-2', date: '2026-12-01', amount: 30 }, { id: 'receipt-3', date: '2026-12-02', amount: 10 }]) {
    const body = { invoiceId: sale.id, paymentId: entry.id, date: entry.date, amount: entry.amount, mode: 'UPI' };
    await post('ledgers/customer/payments', body);
    await post('ledgers/customer/payments', body);
  }
  const stored = (await (await api('sales')).json())[0];
  assert.equal(stored.paidAmount, 60);
  assert.equal(stored.dueAmount, 40);
  assert.deepEqual(JSON.parse(stored.paymentsJson).map((entry: { date: string }) => entry.date), ['2026-11-30', '2026-12-01', '2026-12-02']);
  const statement = await (await api('ledgers/customer/statement')).json();
  assert.equal(statement.summary.totalPaid, 60);
  assert.equal(statement.transactions.filter((entry: { type: string }) => entry.type === 'Payment Received').length, 3);
  const tooMuch = await api('ledgers/customer/payments', 'POST', { invoiceId: sale.id, paymentId: 'too-much', date: '2026-12-02', amount: 41, mode: 'Cash' });
  assert.equal(tooMuch.status, 400);
  const pdf = await api('sales/pdf?invoice=2&size=A5');
  assert.equal(pdf.headers.get('Content-Type'), 'application/pdf');
  const pdfText = await pdf.text();
  assert.equal(pdfText.slice(0, 4), '%PDF');
  for (const label of ['(Freight)', '(Packing)', '(20.00)', '(10.00)']) assert.ok(pdfText.includes(label), label);
  assert.ok(!pdfText.includes('(Unused Charge)'));
  const ledgerPdf = await api('ledgers/customer/pdf?includeBank=false');
  assert.equal((await ledgerPdf.text()).slice(0, 4), '%PDF');
});

test('the PDF download fetch uses prepared device records when the cloud rejects direct requests', async (t) => {
  const rejectDirectRequest = t.mock.fn(async () => Response.json({ error: 'Set up this device before using the cloud workspace.' }, { status: 409 }));
  t.mock.method(globalThis, 'fetch', (url: string) => offlineFetch(url, undefined, rejectDirectRequest));

  await assert.rejects(fetchPdf('/api/sales/pdf?invoice=2'), /Set up this device/);
  assert.equal(rejectDirectRequest.mock.callCount(), 1);

  await setup();
  const sale = await post('sales', invoice());
  const invoicePdf = await fetchPdf(`/api/sales/pdf?invoice=${sale.invoiceNumber}&size=A5&bank=false`);
  const statementPdf = await fetchPdf('/api/ledgers/customer/pdf?includeBank=false');
  assert.match(await invoicePdf.text(), /^%PDF/);
  assert.match(await statementPdf.text(), /^%PDF/);
  assert.equal(rejectDirectRequest.mock.callCount(), 1);
});

test('local catalog creates retain secondary units and relate them in all reads', async () => {
  await setup();
  const item = await post('items', { name: 'Nails', groupId: 'hardware', primaryUomId: 'pcs', secondaryUom: 'GMS', conversionRate: 1000 });
  assert.equal((item.primaryUom as JsonObject).uqc, 'PCS');
  assert.equal(item.secondaryUom, 'GMS');
  const duplicate = await api('items', 'POST', { name: ' n a i l s ', preventDuplicate: true, groupId: 'hardware', primaryUomId: 'pcs' });
  assert.equal(duplicate.status, 409);
  const saved = await (await api('items/' + item.id, 'PATCH', { primaryUomPrice: 120 })).json();
  assert.equal(saved.primaryUomPrice, 120);
  assert.equal(saved.secondaryUom, 'GMS');
  await post('sales', invoice());
  const report = await (await api('reports?type=stock-summary')).json();
  assert.ok(report);
  const dash = await (await api('dashboard')).json();
  assert.equal(dash.sales, 100);
  assert.equal(dash.topSelling[0].name, 'Nails');
});

test('renaming a ledger updates all linked local documents in the same transaction', async () => {
  await setup();
  await post('sales', invoice());
  const result = await api('ledgers/customer', 'PATCH', { name: 'Altaf' });
  assert.equal(result.status, 200);
  assert.equal((await (await api('sales')).json())[0].partyName, 'Altaf');
  assert.equal((await (await api('ledgers/customer/statement')).json()).summary.totalBilled, 100);
});

test('online and offline report calculations use the same rows even when storage returns a different record order', async () => {
  await setup();
  await post('items', { name: 'Screws', groupId: 'hardware', primaryUomId: 'pcs' });
  await post('items', { name: 'Nails', groupId: 'hardware', primaryUomId: 'pcs' });
  await post('sales', invoice({ paidAmount: 20, paymentDate: '2026-12-01', paymentMode: 'Cash' }));
  const tables = await offlineTransaction(false, state => state.tables());
  const reversed = Object.fromEntries(Object.entries(tables).map(([table, rows]) => [table, rows.slice().reverse()])) as typeof tables;
  for (const type of reportRoutes) {
    const request = new Request(`http://localhost/api/reports?type=${type}&ledgerId=customer`);
    const expected = reportFromTables(request, tables);
    const actual = reportFromTables(request, reversed);
    assert.equal(actual.status, 200, type);
    assert.deepEqual(await actual.json(), await expected.json(), type);
  }
});

test('in-flight operations keep stable IDs and subsequent writes rebase after acknowledgement', async () => {
  await setup();
  const sale = await post('sales', invoice());
  const first = await getPendingOperations();
  await releasePendingOperations(first.map(operation => operation.operationId));
  assert.deepEqual(await getPendingOperations(), first);
  await post('ledgers/customer/payments', { invoiceId: sale.id, paymentId: 'receipt-during-upload', date: '2026-12-02', amount: 20, mode: 'Cash' });
  assert.equal((await getOfflineStatus()).pendingCount, 2);
  await applySyncResponse(acknowledgement(first, 3));
  const following = await getPendingOperations();
  assert.equal(following.length, 1);
  assert.notEqual(following[0].operationId, first[0].operationId);
  assert.equal(following[0].baseRevision, 3);
  assert.equal(following[0].data?.paidAmount, 20);
  await applySyncResponse(acknowledgement(following, 4));
  assert.equal((await getOfflineStatus()).pendingCount, 0);
});

test('a conflict blocks all queued versions of its entity without blocking unrelated sync work', async () => {
  await setup();
  const sale = await post('sales', invoice());
  const first = await getPendingOperations();
  await post('ledgers/customer/payments', { invoiceId: sale.id, paymentId: 'queued-edit', date: '2026-12-02', amount: 20, mode: 'Cash' });
  const response = acknowledgement(first, 2);
  response.results[0].status = 'conflict';
  await applySyncResponse(response);
  const status = await getOfflineStatus();
  assert.equal(status.pendingCount, 2);
  assert.equal(status.conflictCount, 1);
  assert.equal(status.syncableCount, 0);
  assert.equal((await getPendingOperations()).length, 0);
});

test('combined overpayments from sync remain visible as a record warning', async () => {
  await setup();
  await post('sales', invoice());
  const operations = await getPendingOperations();
  const response = acknowledgement(operations, 2);
  response.results[0].record.data!.paidAmount = 110;
  response.results[0].record.data!.paymentsJson = JSON.stringify([{ id: 'remote-1', date: '2026-12-01', amount: 60, mode: 'Cash' }, { id: 'remote-2', date: '2026-12-02', amount: 50, mode: 'Cash' }]);
  await applySyncResponse(response);
  const status = await getOfflineStatus();
  assert.equal(status.recordWarnings.length, 1);
  assert.match(status.recordWarnings[0].message, /exceed/);
});

test('an acknowledged merged receipt is preserved in the display and in later queued edits', async () => {
  await setup();
  const sale = await post('sales', invoice());
  const first = await getPendingOperations();
  await post('ledgers/customer/payments', { invoiceId: sale.id, paymentId: 'local-new', date: '2026-12-02', amount: 20, mode: 'Cash' });
  const response = acknowledgement(first, 2);
  response.results[0].record.data!.paymentsJson = JSON.stringify([{ id: 'other-device', date: '2026-12-01', amount: 30, mode: 'Cash' }]);
  await applySyncResponse(response);
  const following = await getPendingOperations();
  assert.equal(following[0].data?.paidAmount, 50);
  assert.equal(JSON.parse(String(following[0].data?.paymentsJson)).length, 2);
  assert.equal((await (await api('sales')).json())[0].paidAmount, 50);
});

test('conflicts remain visible until explicitly resolved, server deletion creates a local tombstone', async () => {
  await setup();
  const item = await post('items', { name: 'Nails', groupId: 'hardware', primaryUomId: 'pcs' });
  const operations = await getPendingOperations();
  const server: JsonObject = { ...item, name: 'Nails revised' }; delete server.group; delete server.primaryUom;
  const response = acknowledgement(operations, 2);
  response.results[0] = { ...response.results[0], status: 'conflict', record: { table: 'Item', id: String(item.id), revision: 2, deleted: false, data: server } };
  await applySyncResponse(response);
  assert.equal((await listOfflineConflicts()).length, 1);
  assert.equal((await getPendingOperations()).length, 0);
  await resolveOfflineConflict('Item', String(item.id), 'server');
  assert.equal((await (await api('items')).json())[0].name, 'Nails revised');
  await applySyncResponse({ version: 1, cursor: 3, hasMore: false, results: [], changes: [{ cursor: 3, record: { table: 'Item', id: String(item.id), revision: 3, deleted: true, data: null } }] });
  assert.equal((await (await api('items')).json()).length, 0);
  assert.equal((await getOfflineStatus()).pendingCount, 0);
});

test('logout locks offline data without dropping unsynced work, unsupported actions return an error', async () => {
  await setup();
  await post('sales', invoice());
  assert.equal((await api('users', 'POST', { name: 'No phantom success' })).status, 501);
  const logout = await api('auth/logout', 'POST');
  assert.equal(logout.status, 200);
  assert.equal((await api('sales')).status, 401);
  assert.equal((await getOfflineStatus()).pendingCount, 1);
  await setOfflineUser(user, { explicitLogin: true });
  assert.equal((await (await api('sales')).json()).length, 1);
  await assert.rejects(configureOfflineDevice({ deviceId: 'other', role: 'phone' }), /already paired/);
  await assert.rejects(configureOfflineDevice({ deviceId: 'device-test-123', role: 'laptop' }), /already paired/);
});

test('laptop browser saves sales and challans offline with a shared odd number stream', async () => {
  await setup('laptop');
  const challan = await post('delivery-challans', draft('challan-laptop-test-12345'));
  assert.equal(challan.challanNumber, '1');
  const converted = await post('sales', invoice({ fromChallanNumber: '1' }));
  assert.equal(converted.invoiceNumber, '1');
  assert.equal((await post('sales', invoice())).invoiceNumber, '3');
  assert.equal((await post('delivery-challans', draft('challan-laptop-next-12345'))).challanNumber, '5');
  assert.equal((await api('sales')).headers.get('X-ERP-Storage'), 'device');
});

test('the first phone seed reserves deleted legacy numbers while later laptop numbers do not consume its even stream', async () => {
  await configureOfflineDevice({ deviceId: 'phone-number-floor', role: 'phone' });
  await seedOfflineDatabase({ records: [], user, numberFloor: 201 });
  assert.equal((await (await api('document-number')).json()).nextNumber, '202');
  const first = await post('delivery-challans', draft('challan-floor-test-1234'));
  assert.equal(first.challanNumber, '202');
  await applySyncResponse({ version: 1, cursor: 1, hasMore: false, results: [], numberFloor: 999,
    changes: [{ cursor: 1, record: record('DeliveryChallan', 'laptop-challan', { challanNumber: '999', challanDate: '02-12-2026', partyName: 'Customer' }) }] });
  assert.equal((await (await api('document-number')).json()).nextNumber, '204');
  await assert.rejects(seedOfflineDatabase({ records: [], numberFloor: -2 }), /Invalid document number floor/);
});

test('an interrupted initial phone setup can verify the network session and finish its seed', async () => {
  await configureOfflineDevice({ deviceId: 'phone-interrupted-setup', role: 'phone' });
  const response = await offlineFetch('http://localhost/api/auth/me', {}, async () => Response.json({ authenticated: true, user: { ...user, password: 'not-cached' } }));
  assert.equal(response.status, 200);
  const partial = await getOfflineStatus();
  assert.equal(partial.ready, false);
  assert.equal(partial.locked, false);
  assert.equal(partial.user?.password, undefined);
  assert.equal((await api('sales')).status, 503);
  await seedOfflineDatabase({ records: [], user, cursor: 3 });
  assert.equal((await getOfflineStatus()).ready, true);
  assert.equal((await api('sales')).status, 200);
});

test('offline logout survives reconnection and still requires an explicit verified native login', async () => {
  await setup();
  await post('sales', invoice());
  await api('auth/logout', 'POST');
  assert.equal((await getOfflineStatus()).logoutPending, true);
  const calls: string[] = [];
  const network: typeof fetch = async input => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname; calls.push(path);
    if (path === '/api/auth/logout') return Response.json({ success: true });
    if (path === '/api/auth/login') return new Response('<html>Signed in</html>', { headers: { 'Content-Type': 'text/html' } });
    return Response.json({ authenticated: true, user });
  };
  const stillLocked = await offlineFetch('http://localhost/api/auth/me', {}, network);
  assert.equal(stillLocked.status, 401);
  assert.deepEqual(calls, ['/api/auth/logout']);
  const flushed = await getOfflineStatus();
  assert.equal(flushed.logoutPending, false);
  assert.equal(flushed.requiresLogin, true);
  assert.equal(flushed.pendingCount, 1);
  assert.equal((await offlineFetch('http://localhost/api/auth/me', {}, unreachable)).status, 401);
  await assert.rejects(setOfflineUser(user), /Sign in again/);
  await offlineFetch('http://localhost/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=fixture&password=fixture' }, network);
  assert.equal((await getOfflineStatus()).locked, false);
  assert.equal((await api('sales')).status, 200);
  assert.deepEqual(calls, ['/api/auth/logout', '/api/auth/login', '/api/auth/me']);
});

test('a native login redirect can be verified by the next auth check without leaking a previous offline session', async () => {
  await setup(); await api('auth/logout', 'POST');
  const network: typeof fetch = async input => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    if (path === '/api/auth/logout') return Response.json({ success: true });
    if (path === '/api/auth/login') return Response.redirect('http://localhost/company/dashboard', 303);
    return Response.json({ authenticated: true, user: { ...user, name: 'New session' } });
  };
  await offlineFetch('http://localhost/api/auth/login', { method: 'POST', body: 'username=fixture&password=fixture' }, network);
  assert.equal((await getOfflineStatus()).locked, true);
  const checked = await offlineFetch('http://localhost/api/auth/me', {}, network);
  assert.equal(checked.status, 200);
  assert.equal((await getOfflineStatus()).user?.name, 'New session');
  assert.equal((await getOfflineStatus()).locked, false);
});

test('an outer window fetch cannot mistake a service-worker pending logout response for server confirmation', async () => {
  await setup(); await api('auth/logout', 'POST');
  let loginAttempted = false;
  const network: typeof fetch = async input => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    if (path === '/api/auth/logout') return Response.json({ success: true }, { headers: { 'X-ERP-Logout-Pending': '1' } });
    loginAttempted = true; return Response.json({ success: true, user });
  };
  const response = await offlineFetch('http://localhost/api/auth/login', { method: 'POST', body: '{}' }, network);
  assert.equal(response.status, 503);
  assert.equal(loginAttempted, false);
  assert.equal((await getOfflineStatus()).logoutPending, true);
  assert.equal((await getOfflineStatus()).locked, true);
});

test('legacy signed-out phone metadata does not unlock from an old server cookie after upgrade', async () => {
  await setup();
  await offlineTransaction(true, state => { state.metadata!.locked = true; state.metadata!.user = null; delete state.metadata!.requiresLogin; delete state.metadata!.logoutPending; });
  const paths: string[] = [];
  const network: typeof fetch = async input => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname; paths.push(path);
    return Response.json(path.endsWith('/logout') ? { success: true } : { authenticated: true, user });
  };
  assert.equal((await offlineFetch('http://localhost/api/auth/me', {}, network)).status, 401);
  assert.deepEqual(paths, ['/api/auth/logout']);
  assert.equal((await getOfflineStatus()).locked, true);
});

test('a prepared laptop fails closed when browser storage is disabled', async () => {
  await setup('laptop');
  let calls = 0;
  const network: typeof fetch = async () => { calls++; return Response.json({ fromNetwork: true }); };
  await offlineFetch('http://localhost/api/sales', {}, network);
  const indexedDB = globalThis.indexedDB;
  try {
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, writable: true, configurable: true });
    const response = await offlineFetch('http://localhost/api/sales', {}, network);
    assert.equal(response.status, 503);
    assert.equal(calls, 0);
  } finally { Object.defineProperty(globalThis, 'indexedDB', { value: indexedDB, writable: true, configurable: true }); }
});

test('a known phone never sends business mutations to the network after losing its storage', async () => {
  await setup(); await api('sales');
  const indexedDB = globalThis.indexedDB;
  try {
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, writable: true, configurable: true });
    const response = await api('sales', 'POST', invoice());
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /saved data is unavailable/);
  } finally { Object.defineProperty(globalThis, 'indexedDB', { value: indexedDB, writable: true, configurable: true }); }
});
