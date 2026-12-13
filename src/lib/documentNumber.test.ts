import { newSaleRequestId } from '@/lib/saleSave';
import { createSession } from '@/lib/auth';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { POST as saveSale, DELETE as deleteSales } from '@/app/api/sales/route';
import { POST as saveChallan, PATCH as editChallan } from '@/app/api/delivery-challans/route';
import { nextDocumentNumber } from '@/lib/documentNumber';
import prisma from '@/lib/prisma';

const require = createRequire(import.meta.url);

test('laptop sales and challans reserve odd numbers and conversion keeps its number', async () => {
  const workspace = process.cwd();
  const previousRole = process.env.ERP_DEVICE_ROLE;
  process.env.ERP_DEVICE_ROLE = 'laptop';
  const fixture = mkdtempSync(path.join(tmpdir(), 'erp-numbering-'));
  const Database = require('better-sqlite3');
  const fixtureDb = new Database(path.join(fixture, 'dev.db'));
  fixtureDb.exec(readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8'));
  fixtureDb.exec(readFileSync(path.join(workspace, 'prisma/migrations/20261121_shared_document_sequence/migration.sql'), 'utf8'));
  fixtureDb.close();
  process.chdir(fixture);
  const account = await prisma.user.create({ data: { username: 'fixture-operator', password: 'fixture-only-password', role: 'Super Admin' } });
  const authHeaders = { cookie: `erp_session=${await createSession({ userId: account.id, username: account.username, name: account.name, role: account.role, rememberMe: true, issuedAt: Date.now() })}` };

  const saleRequest = (body: Record<string, unknown>) => saveSale(new NextRequest('http://localhost/api/sales', {
    method: 'POST', headers: authHeaders, body: JSON.stringify({ requestId: newSaleRequestId(), invoiceDate: '21-11-2026', invoiceAmount: 100, itemsJson: '{"items":[]}', ...body }),
  }));
  const challanRequest = (body: Record<string, unknown> = {}) => saveChallan(new Request('http://localhost/api/delivery-challans', {
    method: 'POST', headers: authHeaders, body: JSON.stringify({ createOnly: true, challanDate: '20-11-2026', partyName: 'Test Party', itemsJson: '{"items":[]}', ...body }),
  }));
  const created = async (response: Response) => {
    const record = await response.json();
    assert.equal(response.status, 201, JSON.stringify(record));
    return record;
  };

  try {
    for (const number of ['1', '3', '5']) {
      assert.equal((await created(await saleRequest({ createOnly: true }))).invoiceNumber, number);
    }
    const challan = await created(await challanRequest({ challanNumber: '1007' }));
    assert.equal(challan.challanNumber, '7');
    assert.equal(await nextDocumentNumber(), '9');
    assert.equal((await created(await saleRequest({ createOnly: true, invoiceNumber: '7' }))).invoiceNumber, '9');
    const conversion = await created(await saleRequest({ createOnly: true, fromChallanNumber: '7', invoiceNumber: '11' }));
    assert.equal(conversion.invoiceNumber, '7');
    assert.equal(conversion.nextNumber, '11');
    const linked = await prisma.deliveryChallan.findUniqueOrThrow({ where: { id: challan.id } });
    assert.equal(linked.billingStatus, 'Billed');
    assert.equal(linked.invoiceNumber, '7');
    assert.equal(linked.challanDate, '20-11-2026');
    assert.equal(await prisma.deliveryChallan.count(), 5);

    assert.equal((await saleRequest({ createOnly: true, fromChallanNumber: '7' })).status, 409);
    const edit = await saleRequest({ id: conversion.id, updatedAt: conversion.updatedAt, invoiceNumber: '7', invoiceAmount: 120, autoGenerateChallan: false });
    assert.equal(edit.status, 200);
    assert.equal((await edit.json()).invoiceNumber, '7');
    assert.equal(await nextDocumentNumber(), '11');

    const results = await Promise.all([
      saleRequest({ createOnly: true, invoiceNumber: '11' }),
      challanRequest({ challanNumber: '11' }),
      saleRequest({ createOnly: true, invoiceNumber: '11' }),
    ]);
    const numbers: string[] = [];
    for (const response of results) {
      const record = await created(response);
      numbers.push(record.invoiceNumber ?? record.challanNumber);
    }
    assert.deepEqual(numbers.sort(), ['11', '13', '15']);

    const reserved = await created(await challanRequest());
    assert.equal(reserved.challanNumber, '17');
    assert.equal((await saleRequest({ invoiceNumber: '17' })).status, 409);
    assert.equal((await saleRequest({ fromChallanNumber: 'missing', createOnly: true })).status, 409);
    assert.equal((await saleRequest({ createOnly: true, paymentDate: 'invalid' })).status, 400);
    assert.equal(await nextDocumentNumber(), '19');
    // A failure while syncing the challan rolls back the invoice and number allocation.
    assert.equal((await saleRequest({ createOnly: true, itemsJson: '{invalid' })).status, 500);
    assert.equal(await nextDocumentNumber(), '19');
    assert.equal(await prisma.saleInvoice.findUnique({ where: { invoiceNumber: '19' } }), null);

    const legacy = await prisma.deliveryChallan.create({
      data: { challanNumber: 'DC-1006', challanDate: '15-11-2026', partyName: 'Test Party' },
    });
    assert.equal(await nextDocumentNumber(), '19');
    const legacyBill = await created(await saleRequest({ createOnly: true, fromChallanNumber: legacy.challanNumber }));
    assert.equal(legacyBill.invoiceNumber, 'DC-1006');
    assert.equal(legacyBill.invoiceDate, '15-11-2026');
    assert.equal(await nextDocumentNumber(), '19');

    const lastSale = await created(await saleRequest({ createOnly: true, autoGenerateChallan: false }));
    assert.equal(lastSale.invoiceNumber, '19');
    assert.equal(await prisma.deliveryChallan.findUnique({ where: { challanNumber: '19' } }), null);
    const removed = await deleteSales(new NextRequest(`http://localhost/api/sales?id=${lastSale.id}`, { method: 'DELETE', headers: authHeaders }));
    assert.equal(removed.status, 200);
    assert.equal(await nextDocumentNumber(), '21');

    // A timed-out browser can retry the same draft without creating a second challan.
    const requestId = 'challan-retry-test-12345678';
    const retries = await Promise.all([
      challanRequest({ requestId }),
      challanRequest({ requestId }),
    ]);
    const retriedRecords = [];
    for (const response of retries) {
      const record = await response.json();
      assert.ok(response.ok, JSON.stringify(record));
      retriedRecords.push(record);
    }
    assert.deepEqual(retriedRecords.map((record) => record.id), [requestId, requestId]);
    assert.deepEqual(retriedRecords.map((record) => record.challanNumber), ['21', '21']);
    assert.equal(await nextDocumentNumber(), '23');
    const changedRetry = await challanRequest({ requestId, partyName: 'Changed after timeout' });
    assert.equal(changedRetry.status, 409);
    assert.equal((await prisma.deliveryChallan.findUniqueOrThrow({ where: { id: requestId } })).partyName, 'Test Party');
    assert.equal((await challanRequest({ requestId: 'invalid' })).status, 400);

    const beforeEdit = await prisma.deliveryChallan.update({
      where: { id: requestId },
      data: { updatedAt: new Date('2020-01-01T00:00:00.000Z') },
    });
    const editPayload = {
      id: requestId,
      updatedAt: beforeEdit.updatedAt,
      challanDate: beforeEdit.challanDate,
      partyName: beforeEdit.partyName,
      status: 'Delivered',
      itemsJson: beforeEdit.itemsJson,
    };
    const editRequest = (body: typeof editPayload) => editChallan(new Request('http://localhost/api/delivery-challans', {
      method: 'PATCH', headers: authHeaders, body: JSON.stringify(body),
    }));
    assert.equal((await editRequest(editPayload)).status, 200);
    assert.equal((await editRequest(editPayload)).status, 200);
    assert.equal((await editRequest({ ...editPayload, partyName: 'Conflicting edit' })).status, 409);
  } finally {
    await prisma.$disconnect();
    process.chdir(workspace);
    if (previousRole === undefined) delete process.env.ERP_DEVICE_ROLE; else process.env.ERP_DEVICE_ROLE = previousRole;
  }
});
