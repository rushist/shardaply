import { newSaleRequestId } from '@/lib/saleSave';
import { createSession } from '@/lib/auth';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { POST as saveSale } from '@/app/api/sales/route';
import { POST as saveChallan } from '@/app/api/delivery-challans/route';
import { POST as saveLedgerPayment } from '@/app/api/ledgers/[id]/payments/route';
import prisma from '@/lib/prisma';
import { getSalePayments, parseSalePayment } from '@/lib/salePayments';
import { normalizeRecordData, mergePaymentAppend } from '@/lib/sync/records';
import type { JsonObject } from '@/lib/sync/protocol';
import { readTable, withLocalDatabase, writeRecord } from './database';

const require = createRequire(import.meta.url);

test('new sales and ledger receipts keep unique IDs while historical receipts retain stable IDs', async () => {
  const workspace = process.cwd();
  const directory = mkdtempSync(path.join(tmpdir(), 'erp-receipt-ids-'));
  const Database = require('better-sqlite3');
  const raw = new Database(path.join(directory, 'dev.db'));
  raw.exec(readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8'));
  raw.exec(readFileSync(path.join(workspace, 'prisma/migrations/20261121_shared_document_sequence/migration.sql'), 'utf8'));
  raw.close();
  process.chdir(directory);
  const account = await prisma.user.create({ data: { username: 'fixture-operator', password: 'fixture-only-password', role: 'Super Admin' } });
  const authHeaders = { cookie: `erp_session=${await createSession({ userId: account.id, username: account.username, name: account.name, role: account.role, rememberMe: true, issuedAt: Date.now() })}` };
  try {
    const requestSale = (body: Record<string, unknown>) => saveSale(new NextRequest('http://localhost/api/sales', { method: 'POST', headers: authHeaders, body: JSON.stringify({ createOnly: true, requestId: newSaleRequestId(), invoiceDate: '01-12-2026', partyName: 'Test party', invoiceAmount: 100, autoGenerateChallan: false, ...body }) }));
    const initialResponse = await requestSale({ paidAmount: 20, paymentStatus: 'Partially Paid', paymentDate: '2026-12-01', paymentMode: 'Cash' });
    assert.equal(initialResponse.status, 201);
    const initial = await initialResponse.json();
    const initialPayments = getSalePayments(initial);
    assert.match(initialPayments[0].id!, /^[a-f0-9-]{36}$/);
    assert.equal(parseSalePayment(initialPayments[0])?.id, initialPayments[0].id);
    const fullResponse = await requestSale({ paidAmount: 100, paymentStatus: 'Paid', paymentMode: 'Cash' });
    const full = await fullResponse.json();
    assert.equal(fullResponse.status, 201);
    assert.notEqual(getSalePayments(full)[0].id, initialPayments[0].id);
    const challanResponse = await saveChallan(new NextRequest('http://localhost/api/delivery-challans', { method: 'POST', headers: authHeaders, body: JSON.stringify({ createOnly: true, requestId: 'challan-sync-date-12345678', challanDate: '01-12-2026', partyName: 'Test party', itemsJson: '{"items":[]}' }) }));
    assert.equal(challanResponse.status, 201);
    const challan = await challanResponse.json();
    withLocalDatabase((db) => {
      const canonical = readTable(db, 'DeliveryChallan').find((record) => record.id === challan.id)!;
      writeRecord(db, 'DeliveryChallan', challan.id, canonical);
    });
    const convertedResponse = await requestSale({ fromChallanNumber: challan.challanNumber });
    assert.equal(convertedResponse.status, 201, JSON.stringify(await convertedResponse.clone().json()));
    assert.equal((await convertedResponse.json()).invoiceNumber, challan.challanNumber);

    const group = await prisma.accountGroup.create({ data: { name: 'Debtors' } });
    const ledger = await prisma.ledger.create({ data: { name: 'Test party', groupId: group.id } });
    const historical = await prisma.saleInvoice.create({ data: { invoiceNumber: '99', invoiceDate: '01-12-2026', partyName: ledger.name, invoiceAmount: 100, paidAmount: 10, dueAmount: 90, paymentStatus: 'Partially Paid', paymentMode: 'Cash' } });
    withLocalDatabase((db) => {
      const canonical = readTable(db, 'SaleInvoice').find((record) => record.id === historical.id)!;
      assert.match(canonical.updatedAt as string, /Z$/);
      writeRecord(db, 'SaleInvoice', historical.id, canonical);
      const stored = db.prepare('SELECT updatedAt FROM SaleInvoice WHERE id = ?').get(historical.id) as { updatedAt: string };
      assert.equal(stored.updatedAt, historical.updatedAt.toISOString().replace('Z', '+00:00'));
    });
    assert.equal(getSalePayments(historical)[0].id, `legacy-${historical.id}-0`);
    const paymentId = 'e36f048f-2229-460b-b4ce-9cfb0379c112';
    const requestLedger = () => saveLedgerPayment(new NextRequest('http://localhost/api/ledgers/payments', { method: 'POST', headers: authHeaders, body: JSON.stringify({ invoiceId: historical.id, paymentId, date: '2026-12-02', amount: 15, mode: 'Cash' }) }), { params: Promise.resolve({ id: ledger.id }) });
    assert.equal((await requestLedger()).status, 201);
    assert.equal((await requestLedger()).status, 200);
    const updated = await prisma.saleInvoice.findUniqueOrThrow({ where: { id: historical.id } });
    const payments = getSalePayments(updated);
    assert.equal(payments.length, 2);
    assert.deepEqual(payments.map((payment) => payment.id), [`legacy-${historical.id}-0`, paymentId]);
    const baseline = normalizeRecordData('SaleInvoice', updated.id, JSON.parse(JSON.stringify({ ...historical, createdAt: historical.createdAt.toISOString(), updatedAt: historical.updatedAt.toISOString() })) as JsonObject);
    const laptop = normalizeRecordData('SaleInvoice', updated.id, { ...baseline, paymentsJson: updated.paymentsJson });
    const phone = { ...baseline, paymentsJson: JSON.stringify([...getSalePayments(historical), { id: 'phone-unique-receipt', date: '2026-12-02', amount: 5, mode: 'Cash' }]) };
    const merged = mergePaymentAppend({ table: 'SaleInvoice', id: updated.id, revision: 1, deleted: false, data: baseline }, { table: 'SaleInvoice', id: updated.id, revision: 2, deleted: false, data: laptop }, phone)!;
    assert.equal(merged.paidAmount, 30);
    assert.equal(JSON.parse(merged.paymentsJson as string).length, 3);
  } finally {
    await prisma.$disconnect();
    process.chdir(workspace);
  }
});
