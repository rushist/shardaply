import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { createSession } from './auth';
import prisma from './prisma';
import { newSaleRequestId } from './saleSave';
import { POST as saveSale } from '../app/api/sales/route';
import { POST as saveEstimate } from '../app/api/estimates/route';
import { POST as saveItem } from '../app/api/items/route';
import { POST as recordPayment } from '../app/api/ledgers/[id]/payments/route';
import { GET as readReport } from '../app/api/reports/route';
import { loadReportTables } from './reportTables';
import { dashboard } from './offline/views';
import { offlineFetch, configureOfflineDevice, seedOfflineDatabase, resetOfflineDatabase } from './offline';
import { POST as createLedger } from '../app/api/ledgers/route';
import { getLedgerStatement } from './ledgerStatement';
import { legacySalesDraftKey, readSalesDraft, removeSalesDraft, salesDraftKey } from './salesDraft';
import { formatPartyName } from './partyName';

const draft = () => ({ requestId: newSaleRequestId(), createOnly: true, autoGenerateChallan: false, invoiceDate: '08-12-2026', partyName: 'Fixture customer', taxableValue: 1000, invoiceAmount: 1000, paymentStatus: 'Unpaid', itemsJson: '{"items":[]}' });

test('laptop sales retries retain their ID and number, and stale or unversioned edits are rejected', async () => {
  const workspace = process.cwd();
  const directory = mkdtempSync(path.join(tmpdir(), 'erp-billing-regression-'));
  const Database = createRequire(import.meta.url)('better-sqlite3');
  const db = new Database(path.join(directory, 'dev.db'));
  db.exec(readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8'));
  db.exec(readFileSync(path.join(workspace, 'prisma/migrations/20261121_shared_document_sequence/migration.sql'), 'utf8'));
  db.prepare('INSERT INTO User (id,username,password,name,role,status,updatedAt) VALUES (?,?,?,?,?,?,?)').run('fixture', 'fixture', 'fixture-only', 'Fixture', 'Super Admin', 'Active', new Date().toISOString());
  db.close();
  process.chdir(directory);
  try {
    const token = await createSession({ userId: 'fixture', username: 'fixture', name: 'Fixture', role: 'Super Admin', rememberMe: false, issuedAt: Date.now() });
    const post = (body: unknown) => saveSale(new NextRequest('http://localhost:3000/api/sales', { method: 'POST', headers: { cookie: `erp_session=${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    const body = draft();
    const firstResponse = await post(body);
    assert.equal(firstResponse.status, 201);
    const first = await firstResponse.json();
    const retry = await post(body);
    assert.equal(retry.status, 200);
    assert.equal((await retry.json()).id, first.id);
    assert.equal(await prisma.saleInvoice.count(), 1);
    assert.equal((await post({ ...body, invoiceAmount: 999 })).status, 409);
    const edit = { ...body, createOnly: false, id: first.id, invoiceNumber: first.invoiceNumber };
    assert.equal((await post(edit)).status, 409);
    assert.equal((await post({ ...edit, updatedAt: first.updatedAt, invoiceAmount: 1500 })).status, 200);
    assert.equal((await post({ ...edit, updatedAt: first.updatedAt })).status, 409);
    const latest = await prisma.saleInvoice.findUniqueOrThrow({ where: { id: first.id } });
    assert.equal(latest.invoiceAmount, 1500);

    const request = (url: string, body: unknown) => new NextRequest(`http://localhost/api/${url}`, { method: 'POST', headers: { cookie: `erp_session=${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const group = await prisma.accountGroup.create({ data: { name: 'Customers' } });
    const createdLedger = await createLedger(request('ledgers', { name: formatPartyName('fixture customer'), groupId: group.id }));
    assert.equal(createdLedger.status, 201);
    const ledger = await createdLedger.json();
    assert.equal(ledger.name, 'FIXTURE CUSTOMER');
    assert.equal((await createLedger(request('ledgers', { name: 'Fixture Customer', groupId: group.id }))).status, 409);
    assert.equal((await getLedgerStatement(ledger.id))?.summary.totalBilled, 1500);
    const paid = await recordPayment(request('ledgers/payments', { invoiceId: first.id, paymentId: 'ledger-payment', date: '2026-12-08', amount: 25, mode: 'Cash' }), { params: Promise.resolve({ id: ledger.id }) });
    assert.equal(paid.status, 201);
    assert.equal((await post({ ...edit, updatedAt: latest.updatedAt })).status, 409, 'a ledger receipt invalidates an open sales form');

    const paidDraft = { ...draft(), paidAmount: 100, paymentDate: '2026-12-07', paymentMode: 'Cash', paymentStatus: 'Partially Paid', invoiceTime: '08-12-2026 10:00:00 AM IST', itemsJson: '{"items":[],"invoiceTimestamp":"first clock"}' };
    const originalPaid = await (await post(paidDraft)).json();
    const paidRetry = await post({ ...paidDraft, invoiceTime: '08-12-2026 10:00:01 AM IST', itemsJson: '{"invoiceTimestamp":"new clock","items":[]}' });
    assert.equal(paidRetry.status, 200);
    assert.equal((await paidRetry.json()).id, originalPaid.id);
    assert.equal(JSON.parse(originalPaid.paymentsJson).length, 1);
    assert.equal((await post({ ...paidDraft, paymentDate: '2026-12-06' })).status, 409);
    assert.equal((await post({ ...paidDraft, additionalPayments: [{ id: 'unexpected', date: '2026-12-08', amount: 5, mode: 'Cash' }] })).status, 409);

    const quote = { createOnly: true, documentNumber: 'EST-1001', documentDate: '08-12-2026', partyName: 'First quote', totalAmount: 100, itemsJson: '{"items":[]}' };
    const firstQuote = await (await saveEstimate(request('estimates', quote))).json();
    const changedQuote = await saveEstimate(request('estimates', { ...quote, createOnly: false, id: firstQuote.id, partyName: 'Edited first quote' }));
    assert.equal(changedQuote.status, 200);
    assert.equal((await saveEstimate(request('estimates', { ...quote, partyName: 'Must not overwrite' }))).status, 409);
    const newQuote = await saveEstimate(request('estimates', { ...quote, documentNumber: 'EST-1002', partyName: 'Second quote' }));
    assert.equal(newQuote.status, 201);
    assert.notEqual((await newQuote.json()).id, firstQuote.id);
    assert.equal((await prisma.estimateQuote.findUniqueOrThrow({ where: { id: firstQuote.id } })).partyName, 'Edited first quote');

    const itemGroup = await prisma.itemGroup.create({ data: { name: 'Hardware' } });
    const unit = await prisma.unitOfMeasurement.create({ data: { name: 'Pieces', uqc: 'PCS' } });
    const quickItem = await saveItem(request('items', { preventDuplicate: true, name: 'New quick item', groupId: itemGroup.id, primaryUomId: unit.id, secondaryUom: 'DOZ-Dozens', conversionRate: 1, conversionSecondaryQty: 1 / 12, primaryUomPrice: 10 }));
    assert.equal(quickItem.status, 201);
    const item = await quickItem.json();
    assert.equal(item.primaryUom.uqc, 'PCS');
    assert.equal(item.group.id, itemGroup.id);
    assert.equal(item.gstRate, 0);
    assert.equal(item.secondaryUom, 'DOZ-Dozens');

    await prisma.purchaseInvoice.create({ data: { invoiceNumber: 'P-fixture', invoiceDate: '08-12-2026', supplierName: 'Supplier', taxableValue: 1200, invoiceAmount: 1200, dueAmount: 1200, itemsJson: JSON.stringify({ items: [{ itemId: item.id, quantity: 2, uom: 'PCS' }] }) } });
    const tables = await loadReportTables();
    assert.equal(dashboard(tables).purchases, 1200, 'server dashboard loads real purchase vouchers');
    const reportResponse = await readReport(new Request('http://localhost/api/reports?type=trading-pl', { headers: { cookie: `erp_session=${token}` } }));
    assert.equal(reportResponse.status, 200);
    assert.equal((await reportResponse.json()).trading.purchases, 1200);
  } finally { await prisma.$disconnect(); process.chdir(workspace); }
});

test('a draft for bill 29 can only reopen bill 29 and stops restoring once the bill is saved', () => {
  const entries = new Map<string, string>();
  const storage = { getItem: (key: string) => entries.get(key) ?? null, removeItem: (key: string) => { entries.delete(key); } };
  const edit = { editingInvoiceId: 'bill-29', editingInvoiceVersion: '2026-12-08T09:00:00.000Z' };
  const sales = [{ id: 'bill-29', updatedAt: edit.editingInvoiceVersion }, { id: 'bill-31', updatedAt: edit.editingInvoiceVersion }];
  const snapshot = JSON.stringify(edit);
  entries.set(legacySalesDraftKey, snapshot);
  const key = salesDraftKey(edit);
  entries.set(key, snapshot);
  assert.equal(readSalesDraft(storage, edit, sales)?.key, key);
  assert.equal(readSalesDraft(storage, {}, sales), null);
  assert.equal(readSalesDraft(storage, { editingInvoiceId: 'bill-31' }, sales), null);
  const refreshedSales = [{ id: 'bill-29', updatedAt: '2026-12-08T10:00:00.000Z' }, sales[1]];
  assert.equal(readSalesDraft(storage, edit, refreshedSales), null);
  removeSalesDraft(storage, key, 'older snapshot');
  assert.equal(entries.get(key), snapshot);
  removeSalesDraft(storage, key, snapshot);
  assert.equal(entries.has(key), false);

  const newKey = salesDraftKey({});
  entries.set(newKey, JSON.stringify({ saleRequestId: 'bill-29' }));
  assert.equal(readSalesDraft(storage, {}, refreshedSales), null);
  entries.set(newKey, JSON.stringify({ saleRequestId: 'unsaved-bill' }));
  assert.equal(readSalesDraft(storage, {}, refreshedSales)?.key, newKey);
  assert.equal(readSalesDraft(storage, { fromChallanNumber: '31' }, refreshedSales), null);
});

test('offline phone sales use the same retry and stale-edit protections', async () => {
  await resetOfflineDatabase();
  await configureOfflineDevice({ deviceId: 'fixture-phone-regression', role: 'phone' });
  await seedOfflineDatabase({ records: [], user: { userId: 'fixture', username: 'fixture', name: 'Fixture', role: 'Super Admin' } });
  const post = (body: unknown) => offlineFetch('http://localhost/api/sales', { method: 'POST', body: JSON.stringify(body) }, async () => { throw new Error('Must stay offline'); });
  const body = draft();
  const firstResponse = await post(body);
  assert.equal(firstResponse.status, 201);
  const first = await firstResponse.json();
  const retry = await post(body);
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).id, first.id);
  const edit = { ...body, createOnly: false, id: first.id, invoiceNumber: first.invoiceNumber, updatedAt: first.updatedAt };
  assert.equal((await post({ ...edit, invoiceAmount: 1500 })).status, 200);
  assert.equal((await post(edit)).status, 409);
  const api = (resource: string, body: unknown) => offlineFetch(`http://localhost/api/${resource}`, { method: 'POST', body: JSON.stringify(body) }, async () => { throw new Error('Must stay offline'); });
  const quote = { createOnly: true, documentNumber: 'EST-1001', documentDate: '08-12-2026', partyName: 'First quote', totalAmount: 100 };
  assert.equal((await api('estimates', quote)).status, 201);
  assert.equal((await api('estimates', { ...quote, partyName: 'Must not overwrite' })).status, 409);
  assert.equal((await api('estimates', { ...quote, documentNumber: 'EST-1002' })).status, 201);
  await resetOfflineDatabase();
});
