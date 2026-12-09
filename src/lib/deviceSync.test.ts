import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { configureOfflineDevice, getOfflineStatus, getPendingOperations, offlineTransaction, resetOfflineDatabase, seedOfflineDatabase } from './offline/database';
import { preparePhone, syncPhone } from './deviceSync';
import type { SyncRecord, SyncRequest, SyncResponse } from './sync/protocol';

beforeEach(async () => resetOfflineDatabase());
const user = { userId: 'operator', name: 'Fixture operator', username: 'fixture', role: 'Super Admin' };
const record: SyncRecord = { table: 'Company', id: 'company', deleted: false, revision: 1, data: { id: 'company', name: 'Fixture company' } };
test('phone cannot initialize from an empty cloud database or become ready after a failed baseline', async () => {
  const empty: typeof fetch = async input => Response.json(String(input).endsWith('/me') ? { user } : { configured: true, hasRecords: false });
  await assert.rejects(preparePhone(empty, () => {}), /Sync the laptop first/);
  assert.equal((await getOfflineStatus()).ready, false);
});
test('phone downloads all cloud pages before storing an accepted baseline and stable device identity', async () => {
  let requests = 0;
  const network: typeof fetch = async (input, init) => {
    if (String(input).endsWith('/me')) return Response.json({ user });
    if (!init?.body) return Response.json({ configured: true, hasRecords: true });
    const request = JSON.parse(String(init.body)) as SyncRequest; requests++;
    assert.equal(request.role, 'phone'); assert.deepEqual(request.operations, []);
    return Response.json({ version: 1, cursor: request.cursor + 1, hasMore: requests === 1, results: [], changes: requests === 1 ? [{ cursor: 1, record }] : [] });
  };
  await preparePhone(network, () => {});
  const status = await getOfflineStatus();
  assert.equal(status.ready, true); assert.equal(status.locked, false); assert.equal(status.cursor, 2); assert.equal(requests, 2);
  assert.equal(await offlineTransaction(false, state => state.get('Company', 'company')?.revision), 1);
  assert.equal((await getPendingOperations()).length, 0);
});
test('interrupted uploads keep the original operation ID and payload for an automatic retry', async () => {
  await configureOfflineDevice({ deviceId: 'phone-fixture', role: 'phone' });
  await seedOfflineDatabase({ records: [record], user });
  await offlineTransaction(true, state => state.put('Company', { id: 'company', name: 'Edited while offline' }));
  let sent: SyncRequest | undefined;
  const fail: typeof fetch = async (_input, init) => { sent = JSON.parse(String(init?.body)); throw new Error('Connection lost after upload'); };
  await assert.rejects(syncPhone(fail), /Connection lost/);
  const original = sent!;
  const retry: typeof fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as SyncRequest;
    assert.deepEqual(request.operations, original.operations);
    const response: SyncResponse = { version: 1, cursor: 2, hasMore: false, results: request.operations.map(operation => ({ operationId: operation.operationId, status: 'applied', record: { ...record, revision: 2, data: operation.data } })), changes: [] };
    return Response.json(response);
  };
  await syncPhone(retry); assert.equal((await getOfflineStatus()).pendingCount, 0);
});
test('an incomplete cloud acknowledgement leaves the queued save intact', async () => {
  await configureOfflineDevice({ deviceId: 'phone-fixture', role: 'phone' });
  await seedOfflineDatabase({ records: [record], user });
  await offlineTransaction(true, state => state.put('Company', { id: 'company', name: 'Pending edit' }));
  const network: typeof fetch = async () => Response.json({ version: 1, cursor: 2, hasMore: false, results: [], changes: [] });
  await assert.rejects(syncPhone(network), /invalid response/);
  assert.equal((await getOfflineStatus()).pendingCount, 1);
});
test('initial download protects a deleted document number and the durable legacy floor', async () => {
  const document: SyncRecord = { table: 'SaleInvoice', id: 'deleted-sale', revision: 1, deleted: false, data: { id: 'deleted-sale', invoiceNumber: '204' } };
  const network: typeof fetch = async (input, init) => {
    if (String(input).endsWith('/me')) return Response.json({ user });
    if (!init?.body) return Response.json({ configured: true, hasRecords: true });
    return Response.json({ version: 1, numberFloor: 202, cursor: 2, hasMore: false, results: [], changes: [
      { cursor: 1, record: document }, { cursor: 2, record: { ...document, revision: 2, deleted: true, data: null } },
    ] });
  };
  await preparePhone(network, () => {});
  assert.equal(await offlineTransaction(false, state => state.nextNumber()), '206');
  assert.equal(await offlineTransaction(false, state => state.get('SaleInvoice', 'deleted-sale')?.deleted), true);
});
