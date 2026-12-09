import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { recordDefaults } from '../offline/defaults';
import { syncTables, type DeviceRole, type JsonObject, type SyncOperation, type SyncRecord, type SyncRequest, type SyncTable } from './protocol';
import { syncRecordFields } from './recordFields';
import { normalizeRecordData, SyncValidationError } from './records';
import { SyncConflictError, SyncStore, type SyncDatabase } from './store';

const timestamp = '2026-12-01T08:00:00.000Z';
let operationSequence = 0;

function data(table: SyncTable, id: string, fields: JsonObject = {}): JsonObject {
  return {
    ...recordDefaults[table], id,
    ...(syncRecordFields[table].createdAt ? { createdAt: timestamp } : {}),
    updatedAt: timestamp, ...fields,
  };
}

function put(table: SyncTable, id: string, fields: JsonObject = {}, baseRevision = 0): SyncOperation {
  return { operationId: `fixture-operation-${++operationSequence}`, table, entityId: id, baseRevision, kind: 'put', data: data(table, id, fields) };
}

function remove(table: SyncTable, id: string, baseRevision: number): SyncOperation {
  return { operationId: `fixture-operation-${++operationSequence}`, table, entityId: id, baseRevision, kind: 'delete', data: null };
}

function request(role: DeviceRole, operations: SyncOperation[] = [], cursor = 0, bootstrap = false): SyncRequest {
  return { version: 1, deviceId: `fixture-${role}`, role, cursor, operations, ...(bootstrap ? { bootstrap: true } : {}) };
}

test('one-time snapshot import preserves legacy records and numbering without claiming either browser slot', async () => {
  const pg = new PGlite();
  const store = new SyncStore({ transaction: work => pg.transaction(client => work({ query: (sql, parameters) => client.query(sql, parameters) })) });
  try {
    const response = await store.importSnapshot({ importId: 'snapshot-fixture-12345', numberFloor: 200, records: [
      { table: 'Company', id: 'company', data: data('Company', 'company', { name: 'Existing company' }) },
      { table: 'SaleInvoice', id: 'legacy-even', data: data('SaleInvoice', 'legacy-even', saleFields('2')) },
    ] });
    assert.equal(response.results.every(row => row.status === 'applied'), true);
    assert.equal(response.numberFloor, 200);
    assert.deepEqual(await store.status(), { hasRecords: true, devices: [] });
    await assert.rejects(store.exchange(request('laptop')), /shared website/);
    assert.deepEqual((await store.status()).devices, []);
    const laptop = await store.exchange({ ...request('laptop'), storage: 'browser' });
    const phone = await store.exchange({ ...request('phone'), storage: 'browser' });
    assert.equal(laptop.numberFloor, 200);
    assert.equal(phone.changes.find(change => change.record.id === 'legacy-even')?.record.data?.invoiceNumber, '2');
    await assert.rejects(store.importSnapshot({ importId: 'another-import-12345', numberFloor: 0, records: [
      { table: 'Company', id: 'other', data: data('Company', 'other') },
    ] }), /already contains/);
    await assert.rejects(store.exchange({ ...request('laptop'), storage: 'browser', deviceId: 'another-laptop', snapshotImport: true }), /already paired/);
  } finally { await pg.close(); }
});

test('a conflicting snapshot rolls back every imported record, operation and initialization flag', async () => {
  const pg = new PGlite();
  const store = new SyncStore({ transaction: work => pg.transaction(client => work({ query: (sql, parameters) => client.query(sql, parameters) })) });
  try {
    await assert.rejects(store.importSnapshot({ importId: 'conflicting-import-12345', numberFloor: 200, records: [
      { table: 'UnitOfMeasurement', id: 'first', data: data('UnitOfMeasurement', 'first', { name: 'Pieces', uqc: 'PCS' }) },
      { table: 'UnitOfMeasurement', id: 'duplicate', data: data('UnitOfMeasurement', 'duplicate', { name: 'Pieces', uqc: 'PCS' }) },
    ] }), /No records were imported/);
    assert.deepEqual(await store.status(), { hasRecords: false, devices: [] });
    assert.equal((await pg.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM erp_sync_records')).rows[0].count, 0);
    assert.equal((await pg.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM erp_sync_operations')).rows[0].count, 0);
  } finally { await pg.close(); }
});

const saleFields = (invoiceNumber: string, payments: unknown[] = [], extras: JsonObject = {}): JsonObject => ({
  invoiceNumber, invoiceDate: '01-12-2026', invoiceAmount: 1000,
  partyName: 'Fixture customer', paymentsJson: JSON.stringify(payments), ...extras,
});

test('sync field metadata covers every scalar in the owning Prisma schema', () => {
  const schema = readFileSync('prisma/schema.prisma', 'utf8');
  const models = [...schema.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)];
  for (const table of syncTables) {
    const model = models.find((entry) => entry[1] === table);
    assert.ok(model, table);
    const fields = model[2].split(/\r?\n/).map((line) => line.match(/^\s*(\w+)\s+(String|Int|Float|Boolean|DateTime)(\?)?(?:\s+.*)?$/)).filter((field): field is RegExpMatchArray => field !== null);
    assert.deepEqual(Object.keys(syncRecordFields[table]).sort(), fields.map((entry) => entry[1]).sort(), table);
    for (const [, name, type, optional] of fields) assert.deepEqual(syncRecordFields[table][name], { type, nullable: Boolean(optional) });
  }
});

test('PostgreSQL sync retains operations, revisions, tombstones, receipt history, and incremental cursors', async (t) => {
  const database = new PGlite();
  const adapter: SyncDatabase = {
    transaction: (callback) => database.transaction((client) => callback({
      query: (sql, parameters) => client.query(sql, parameters),
    })),
  };
  let store = new SyncStore(adapter);
  await store.initialize();
  async function reset() {
    await database.exec('TRUNCATE erp_sync_records, erp_sync_changes, erp_sync_operations, erp_sync_devices; UPDATE erp_sync_state SET initialized = FALSE, cursor = 0, number_floor = 0');
    store = new SyncStore(adapter);
  }
  try {
    await t.test('the laptop initializes the cloud; only one device can pair per role', async () => {
      assert.deepEqual(await store.status(), { hasRecords: false, devices: [] });
      await assert.rejects(store.exchange(request('phone', [put('Company', 'company', { name: 'Phone company' })])), SyncConflictError);
      assert.deepEqual((await store.status()).devices, []);
      const seeded = await store.exchange(request('laptop', [put('Company', 'company', { name: 'Office company' })], 0, true));
      assert.equal(seeded.results[0].status, 'applied');
      assert.equal(seeded.changes[0].record.data?.name, 'Office company');
      assert.equal((await store.status()).hasRecords, true);
      await store.exchange(request('phone'));
      await assert.rejects(store.exchange({ ...request('phone'), deviceId: 'another-phone' }), /already paired/);
      await assert.rejects(store.exchange({ ...request('laptop'), deviceId: 'fixture-phone' }), /already paired/);
    });

    await t.test('bootstrap preserves old numbers; new odd/even documents and conversions keep their numbers', async () => {
      await reset();
      const seed = await store.exchange(request('laptop', [
        put('SaleInvoice', 'legacy-sale', saleFields('2')),
        put('DeliveryChallan', 'legacy-challan', { challanNumber: 'DC-004', challanDate: '01-12-2026', partyName: 'Customer' }),
      ], 0, true));
      assert.equal(seed.results.filter((result) => result.status === 'applied').length, 2);
      const laptop = await store.exchange(request('laptop', [
        put('DeliveryChallan', 'odd-challan', { challanNumber: '5', challanDate: '01-12-2026', partyName: 'Customer' }),
        put('SaleInvoice', 'invalid-even-laptop', saleFields('6')),
      ], seed.cursor));
      assert.equal(laptop.results[0].status, 'applied');
      assert.equal(laptop.results[1].status, 'conflict');
      const phone = await store.exchange(request('phone', [
        put('SaleInvoice', 'even-sale', saleFields('6')),
        put('SaleInvoice', 'converted-sale', saleFields('5')),
        put('DeliveryChallan', 'odd-challan', { challanNumber: '5', challanDate: '01-12-2026', partyName: 'Customer', invoiceNumber: '5', billingStatus: 'Billed' }, 1),
      ], laptop.cursor));
      assert.equal(phone.results.every((result) => result.status === 'applied'), true);
      assert.equal(phone.results[1].record.data?.invoiceNumber, '5');
      const duplicate = await store.exchange(request('phone', [put('SaleInvoice', 'duplicate-sale', saleFields('6'))], phone.cursor));
      assert.equal(duplicate.results[0].status, 'conflict');
      const renumber = await store.exchange(request('phone', [put('SaleInvoice', 'even-sale', saleFields('8'), 1)], duplicate.cursor));
      assert.match(renumber.results[0].reason!, /cannot be changed/);
    });

    await t.test('legacy allocation floor survives empty registers and deleted document history', async () => {
      await reset();
      const seeded = await store.exchange({ ...request('laptop', [put('Company', 'company', { name: 'Legacy business' })], 0, true), numberFloor: 200 });
      assert.equal(seeded.numberFloor, 200);
      const created = await store.exchange(request('phone', [put('DeliveryChallan', 'later-deleted', { challanNumber: '202', challanDate: '02-12-2026', partyName: 'Customer' })], seeded.cursor));
      assert.equal(created.numberFloor, 202);
      const deleted = await store.exchange(request('phone', [remove('DeliveryChallan', 'later-deleted', 1)], created.cursor));
      assert.equal(deleted.numberFloor, 202);
      const paired = await store.exchange(request('laptop', [], deleted.cursor));
      assert.equal(paired.numberFloor, 202);
      assert.equal(paired.changes.length, 0);
      await assert.rejects(store.exchange({ ...request('phone'), numberFloor: 999 }), /Only the laptop bootstrap/);
      await assert.rejects(store.exchange({ ...request('laptop'), numberFloor: 999 }), /Only the laptop bootstrap/);
      await assert.rejects(store.exchange({ ...request('laptop', [], deleted.cursor, true), numberFloor: -1 }), /valid document number floor/);
      await assert.rejects(store.exchange({ ...request('laptop', [], deleted.cursor, true), numberFloor: Number.MAX_SAFE_INTEGER + 1 }), /valid document number floor/);
    });

    await t.test('schema upgrade backfills the floor from a deleted document earlier put', async () => {
      await reset();
      const seeded = await store.exchange(request('laptop', [put('DeliveryChallan', 'old-challan', { challanNumber: '101', challanDate: '01-12-2026', partyName: 'Customer' })], 0, true));
      await store.exchange(request('laptop', [remove('DeliveryChallan', 'old-challan', 1)], seeded.cursor));
      await database.exec('ALTER TABLE erp_sync_state DROP COLUMN number_floor');
      store = new SyncStore(adapter);
      const upgraded = await store.exchange(request('laptop'));
      assert.equal(upgraded.numberFloor, 101);
      assert.equal(upgraded.changes.at(-1)?.record.deleted, true);
    });

    await t.test('retrying the same operation returns its original result without applying it twice', async () => {
      await reset();
      const operation = put('Company', 'company', { name: 'First name' });
      const initial = await store.exchange(request('laptop', [operation], 0, true));
      const update = await store.exchange(request('laptop', [put('Company', 'company', { name: 'Later name' }, 1)], initial.cursor));
      store = new SyncStore(adapter); // Another process/store instance reads the committed cloud state.
      const retry = await store.exchange(request('laptop', [operation], update.cursor));
      assert.deepEqual(retry.results, initial.results);
      assert.equal(retry.cursor, update.cursor);
      assert.equal(retry.changes.length, 0);
      const changedOperation = { ...operation, data: data('Company', 'company', { name: 'Different payload' }) };
      await assert.rejects(store.exchange(request('laptop', [put('Company', 'should-rollback'), changedOperation], update.cursor)), /reused/);
      const rows = await database.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM erp_sync_records WHERE entity_id = 'should-rollback'");
      assert.equal(rows.rows[0].count, 0);
    });

    await t.test('concurrent edits conflict and a tombstone prevents stale resurrection', async () => {
      await reset();
      const initial = await store.exchange(request('laptop', [put('Company', 'company')], 0, true));
      const office = await store.exchange(request('laptop', [put('Company', 'company', { phone: '11111' }, 1)], initial.cursor));
      const staleOperation = put('Company', 'company', { phone: '22222' }, 1);
      const stale = await store.exchange(request('phone', [staleOperation], initial.cursor));
      assert.equal(stale.results[0].status, 'conflict');
      assert.equal(stale.results[0].record.data?.phone, '11111');
      assert.deepEqual((await store.exchange(request('phone', [staleOperation], office.cursor))).results, stale.results);
      const deleted = await store.exchange(request('laptop', [remove('Company', 'company', 2)], office.cursor));
      assert.equal(deleted.results[0].record.deleted, true);
      const resurrection = await store.exchange(request('phone', [put('Company', 'company', { name: 'Stale' }, 2)], office.cursor));
      assert.equal(resurrection.results[0].status, 'conflict');
      assert.equal(resurrection.results[0].record.deleted, true);
      assert.match(resurrection.results[0].reason!, /deleted/);
      const idempotentDelete = await store.exchange(request('laptop', [remove('Company', 'company', 2)], deleted.cursor));
      assert.equal(idempotentDelete.cursor, deleted.cursor);
    });

    await t.test('dependent master records commit together, malformed batches and missing parents roll back', async () => {
      await reset();
      await store.exchange(request('laptop', [], 0, true));
      const group = put('ItemGroup', 'group', { name: 'Plywood' });
      const unit = put('UnitOfMeasurement', 'unit', { name: 'PCS', uqc: 'PCS-PIECES' });
      const item = put('Item', 'item', { name: 'Ply 12mm', groupId: 'group', primaryUomId: 'unit', secondaryUom: 'SQF', hsnCode: '4412' });
      const saved = await store.exchange(request('phone', [item, group, unit]));
      assert.equal(saved.results.every((result) => result.status === 'applied'), true);
      const before = saved.cursor;
      await assert.rejects(store.exchange(request('laptop', [put('Company', 'rollback-company'), remove('UnitOfMeasurement', 'unit', 1)], before)), /missing record/);
      assert.equal((await store.exchange(request('phone', [], before))).changes.length, 0);
      const malformed = put('Item', 'missing-field', { name: 'Bad item' });
      delete malformed.data!.groupId;
      await assert.rejects(store.exchange(request('phone', [malformed], before)), /missing groupId/);
      await assert.rejects(store.exchange(request('phone', [put('SaleInvoice', 'bad-json', saleFields('2', [], { itemsJson: 'not-json' }))], before)), SyncValidationError);
    });

    await t.test('receipt appends from both devices merge with dates and retain overpayment for review', async () => {
      await reset();
      const itemsJson = JSON.stringify({ items: [{ itemName: 'Plywood', quantity: 1 }], paidAmount: 0, dueAmount: 1000, paymentStatus: 'Unpaid' });
      const seed = await store.exchange(request('laptop', [put('SaleInvoice', 'invoice', saleFields('1', [], { itemsJson }))], 0, true));
      const paymentA = { id: 'receipt-office', date: '2026-12-01', amount: 600, mode: 'Cash' };
      const paymentB = { id: 'receipt-phone', date: '2026-12-02', amount: 500, mode: 'UPI', reference: 'fixture-reference' };
      const laptop = await store.exchange(request('laptop', [put('SaleInvoice', 'invoice', saleFields('1', [paymentA], { itemsJson }), 1)], seed.cursor));
      const phone = await store.exchange(request('phone', [put('SaleInvoice', 'invoice', saleFields('1', [paymentB], { itemsJson }), 1)], seed.cursor));
      const merged = phone.results[0].record;
      assert.equal(phone.results[0].status, 'applied');
      assert.equal(merged.revision, 3);
      assert.equal(merged.data?.paidAmount, 1100);
      assert.equal(merged.data?.dueAmount, 0);
      assert.equal(merged.data?.paymentMode, 'UPI');
      assert.deepEqual(JSON.parse(merged.data!.paymentsJson as string), [paymentA, paymentB]);
      assert.match(merged.warning!, /exceed/);
      const printed = JSON.parse(merged.data!.itemsJson as string);
      assert.equal(printed.paidAmount, 1100);
      assert.equal(printed.paymentStatus, 'Paid');
      assert.equal(phone.changes.at(-1)?.record.warning, merged.warning);
      assert.equal((await store.exchange(request('laptop', [], laptop.cursor))).changes.at(-1)?.record.revision, 3);
    });

    await t.test('conflicting receipt edits and simultaneous line changes remain conflicts', async () => {
      await reset();
      const payment = { id: 'existing-receipt', date: '2026-11-30', amount: 100, mode: 'Cash' };
      await store.exchange(request('laptop', [put('SaleInvoice', 'invoice', saleFields('1', [payment]))], 0, true));
      await store.exchange(request('laptop', [put('SaleInvoice', 'invoice', saleFields('1', [{ ...payment, date: '2026-12-01' }]), 1)]));
      const append = { id: 'phone-receipt', date: '2026-12-02', amount: 50, mode: 'Cash' };
      const conflict = await store.exchange(request('phone', [put('SaleInvoice', 'invoice', saleFields('1', [payment, append]), 1)]));
      assert.equal(conflict.results[0].status, 'conflict');
      const changedLines = await store.exchange(request('phone', [put('SaleInvoice', 'invoice', saleFields('1', [payment, append], { taxableValue: 900 }), 1)]));
      assert.equal(changedLines.results[0].status, 'conflict');
    });

    await t.test('legacy receipts get stable IDs and malformed receipt histories are rejected', async () => {
      const legacy = data('SaleInvoice', 'legacy', saleFields('1', [], { paymentsJson: null, paidAmount: 200, paymentMode: 'Cash', paymentStatus: 'Partially Paid' }));
      const normalized = normalizeRecordData('SaleInvoice', 'legacy', legacy);
      assert.deepEqual(JSON.parse(normalized.paymentsJson as string), [{ id: 'legacy-legacy-0', date: '2026-12-01', amount: 200, mode: 'Cash' }]);
      assert.deepEqual(normalizeRecordData('SaleInvoice', 'legacy', normalized), normalized);
      assert.throws(() => normalizeRecordData('SaleInvoice', 'bad', data('SaleInvoice', 'bad', saleFields('1', [null]))), SyncValidationError);
      const receipt = { id: 'duplicate', date: '2026-12-01', amount: 1, mode: 'Cash' };
      assert.throws(() => normalizeRecordData('SaleInvoice', 'bad', data('SaleInvoice', 'bad', saleFields('1', [receipt, receipt]))), SyncValidationError);
      assert.throws(() => normalizeRecordData('SaleInvoice', 'bad', data('SaleInvoice', 'bad', saleFields('1', [{ ...receipt, date: '2026-02-30' }]))), SyncValidationError);
    });

    await t.test('a first snapshot larger than a pull page resumes without losing records', async () => {
      await reset();
      const operations = Array.from({ length: 501 }, (_, index) => put('UnitOfMeasurement', `unit-${index}`, { name: `Unit ${index}`, uqc: `U${index}` }));
      const first = await store.exchange(request('laptop', operations, 0, true));
      assert.equal(first.results.length, 501);
      assert.equal(first.hasMore, true);
      assert.equal(first.cursor, 500);
      assert.equal(first.changes.length, 500);
      const last = await store.exchange(request('phone', [], first.cursor));
      assert.equal(last.hasMore, false);
      assert.equal(last.cursor, 501);
      assert.equal(last.changes.length, 1);
      const fresh = await store.exchange(request('phone'));
      const records = new Map<string, SyncRecord>();
      for (const change of fresh.changes) records.set(change.record.id, change.record);
      for (const change of last.changes) records.set(change.record.id, change.record);
      assert.equal(records.size, 501);
    });
  } finally {
    await database.close();
  }
});
