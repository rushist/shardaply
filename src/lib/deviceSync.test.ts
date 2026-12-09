import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { configureOfflineDevice, getOfflineStatus, getPendingOperations, offlineTransaction, resetOfflineDatabase, seedOfflineDatabase } from './offline/database';
import { prepareDevice, preparePhone, syncDevice, syncPhone } from './deviceSync';
import type { SyncRecord, SyncRequest, SyncResponse } from './sync/protocol';

beforeEach(async () => resetOfflineDatabase());
const user = { userId: 'operator', name: 'Fixture operator', username: 'fixture', role: 'Super Admin' };
const record: SyncRecord = { table: 'Company', id: 'company', deleted: false, revision: 1, data: { id: 'company', name: 'Fixture company' } };
test('phone cannot initialize from an empty cloud database or become ready after a failed baseline', async () => {
  const empty: typeof fetch = async input => Response.json(String(input).endsWith('/me') ? { user } : { configured: true, hasRecords: false });
  await assert.rejects(preparePhone(empty, () => {}), /one-time cloud import/);
  assert.equal((await getOfflineStatus()).ready, false);
});

for (const role of ['laptop', 'phone'] as const) {
  test(`${role} browser prepares and retries local saves with its own permanent role and number parity`, async () => {
    let preparing = true;
    let identity: string | undefined;
    const network: typeof fetch = async (input, init) => {
      if (String(input).endsWith('/me')) return Response.json({ user });
      if (!init?.body) return Response.json({ configured: true, hasRecords: true, devices: [] });
      const request = JSON.parse(String(init.body)) as SyncRequest;
      assert.equal(request.role, role);
      identity ??= request.deviceId;
      assert.equal(request.deviceId, identity);
      return Response.json({ version: 1, numberFloor: 200, cursor: preparing ? 1 : 2, hasMore: false,
        results: request.operations.map(operation => ({ operationId: operation.operationId, status: 'applied', record: { ...record, revision: 2, data: operation.data } })),
        changes: preparing ? [{ cursor: 1, record }] : [] });
    };
    await prepareDevice(network, role, () => {});
    assert.equal((await getOfflineStatus()).role, role);
    assert.equal(await offlineTransaction(false, state => state.nextNumber()), role === 'laptop' ? '201' : '202');
    preparing = false;
    await offlineTransaction(true, state => state.put('Company', { id: 'company', name: 'Saved on this device' }));
    await syncDevice(network);
    assert.equal((await getOfflineStatus()).pendingCount, 0);
    assert.equal((await getOfflineStatus()).deviceId, identity);
  });
}

test('setup refuses a role claimed by another browser before locking the local device identity', async () => {
  const network: typeof fetch = async input => Response.json(String(input).endsWith('/me') ? { user } : {
    configured: true, hasRecords: true, devices: [{ role: 'laptop', deviceId: 'existing-laptop-browser' }],
  });
  await assert.rejects(prepareDevice(network, 'laptop', () => {}), /already paired/);
  assert.equal((await getOfflineStatus()).role, undefined);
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
