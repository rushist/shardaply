import assert from 'node:assert/strict';
import test from 'node:test';
import { accountBalances, businessDate, financialSummary, linePrimaryQuantity, stockBalances } from './businessMetrics';
import { dashboard } from './offline/views';
import { reportFromTables } from './offline/reports';
import type { OfflineTables } from './offline/database';
import { syncTables, type JsonObject } from './sync/protocol';

function fixture(): OfflineTables {
  const tables = Object.fromEntries(syncTables.map(table => [table, []])) as unknown as OfflineTables;
  tables.AccountGroup = [{ id: 'customers', name: 'Customers' }, { id: 'suppliers', name: 'Suppliers' }, { id: 'cash', name: 'Cash-in-Hand' }];
  tables.Ledger = [{ id: 'customer', name: 'Customer', groupId: 'customers' }, { id: 'supplier', name: 'Supplier', groupId: 'suppliers' }, { id: 'cash', name: 'Cash', groupId: 'cash' }];
  tables.UnitOfMeasurement = [{ id: 'pcs', uqc: 'PCS', name: 'Pieces' }, { id: 'kg', uqc: 'KGS-KILOGRAMS', name: 'Kilograms' }];
  tables.ItemGroup = [{ id: 'hardware', name: 'Hardware' }];
  tables.Item = [{ id: 'ply', name: 'Ply', groupId: 'hardware', primaryUomId: 'pcs', secondaryUom: 'SQF', openingStockQty: 10, openingStockRate: 100, purchasePrice: 100, reorderLevel: 9 }];
  return tables;
}
const sale = (fields: JsonObject = {}): JsonObject => ({ id: 'sale', invoiceNumber: '1', invoiceDate: '08-12-2026', partyName: 'Customer', taxableValue: 1000, invoiceAmount: 1000, paidAmount: 0, paymentStatus: 'Unpaid', ...fields });
const purchase = (fields: JsonObject = {}): JsonObject => ({ id: 'purchase', invoiceNumber: 'P1', invoiceDate: '08-12-2026', supplierName: 'Supplier', taxableValue: 1200, invoiceAmount: 1200, dueAmount: 1200, paymentStatus: 'Unpaid', ...fields });
const report = (tables: OfflineTables, query: string) => reportFromTables(new Request(`http://localhost/api/reports?${query}`), tables).json();

test('a fully paid sale clears customer trial balance and posts cash without counting revenue twice', async () => {
  const tables = fixture();
  tables.SaleInvoice = [sale({ paymentsJson: JSON.stringify([{ id: 'receipt', date: '2026-12-08', amount: 1000, mode: 'Cash' }]) })];
  const balance = await report(tables, 'type=trial-balance');
  assert.equal(balance.rows.find((row: JsonObject) => row.id === 'customer').closingDr, 0);
  assert.equal(balance.rows.find((row: JsonObject) => row.id === 'cash').closingDr, 1000);
  assert.equal(balance.summary.totalClosingDr, 1000);
  assert.equal(balance.summary.totalClosingCr, 1000);
  assert.equal(balance.summary.isBalanced, true);
  const metrics = dashboard(tables);
  assert.equal(metrics.sales, 1000);
  assert.equal(metrics.receivables, 0);
  assert.equal(metrics.cashBank, 1000);
});

test('multiple receipts use their payment dates and carry old invoices into the period opening', async () => {
  const tables = fixture();
  tables.SaleInvoice = [sale({ invoiceDate: '15-11-2026', paymentsJson: JSON.stringify([
    { date: '2026-11-30', amount: 200, mode: 'Cash' },
    { date: '2026-12-03', amount: 300, mode: 'Cash' },
    { date: '2026-12-09', amount: 500, mode: 'UPI' },
  ]) })];
  const period = { start: '2026-12-01', end: '2026-12-08' };
  const customer = accountBalances(tables, period).find(row => row.id === 'customer')!;
  assert.equal(customer.openingDr, 800);
  assert.equal(customer.transactionCr, 300);
  assert.equal(customer.closingDr, 500);
  assert.equal(financialSummary(tables, period).sales, 0);
  const cashFlow = await report(tables, 'type=cash-flow&startDate=2026-12-01&endDate=2026-12-08');
  assert.equal(cashFlow.operating.cashReceiptsFromCustomers, 300);
  assert.equal(cashFlow.summary.openingCashBank, 200);
  assert.equal(cashFlow.summary.closingCashBank, 500);
});

test('saved purchases feed dashboard, P&L, supplier balances and cash payments', async () => {
  const tables = fixture();
  tables.PurchaseInvoice = [purchase({ dueAmount: 700, itemsJson: JSON.stringify({ items: [], paymentMode: 'Cash' }) })];
  const metrics = dashboard(tables);
  assert.equal(metrics.purchases, 1200);
  assert.equal(metrics.payables, 700);
  assert.equal(metrics.cashBank, -500);
  const pl = await report(tables, 'type=trading-pl&startDate=2026-12-01&endDate=2026-12-31');
  assert.equal(pl.trading.purchases, 1200);
  assert.equal(pl.profitAndLoss.netLoss, 1200);
  const balance = await report(tables, 'type=trial-balance');
  assert.equal(balance.summary.isBalanced, true);
  assert.equal(balance.rows.find((row: JsonObject) => row.id === 'supplier').closingCr, 700);
});

test('stock derives purchases and sales, observes period bounds, and recalculates after edits and deletes', async () => {
  const tables = fixture();
  tables.PurchaseInvoice = [purchase({ invoiceDate: '30-11-2026', itemsJson: JSON.stringify({ items: [{ itemId: 'ply', quantity: 2, uom: 'PCS' }] }) })];
  tables.SaleInvoice = [sale({ itemsJson: JSON.stringify({ items: [{ itemId: 'ply', quantity: 3, uom: 'PCS' }] }) })];
  let stock = stockBalances(tables, { start: '2026-12-01', end: '2026-12-31' })[0];
  assert.equal(stock.openingQty, 12);
  assert.equal(stock.closingQty, 9);
  assert.equal(stock.stockValue, 900);
  assert.equal(stockBalances(tables, { end: '2026-11-29' })[0].closingQty, 10);
  const low = await report(tables, 'type=low-stock');
  assert.equal(low.rows.length, 1);
  assert.equal(low.rows[0].closingQty, 9);
  tables.SaleInvoice[0].itemsJson = JSON.stringify({ items: [{ itemId: 'ply', quantity: 1, uom: 'PCS' }] });
  assert.equal(stockBalances(tables)[0].closingQty, 11);
  tables.SaleInvoice = [];
  stock = stockBalances(tables)[0];
  assert.equal(stock.closingQty, 12);
});

test('stock quantities normalize dozen, gram and dimension units, while display choices stay in primary units', () => {
  const tables = fixture();
  const screws = { id: 'screws', primaryUomId: 'pcs', secondaryUom: 'DOZ' };
  const nails = { id: 'nails', primaryUomId: 'kg', secondaryUom: 'GMS' };
  assert.equal(linePrimaryQuantity({ quantity: 3, uom: 'DOZ' }, screws, tables), 36);
  assert.equal(linePrimaryQuantity({ quantity: 36, uom: 'PCS', quantityUom: 'DOZ' }, screws, tables), 36);
  assert.equal(linePrimaryQuantity({ quantity: 750, uom: 'GMS' }, nails, tables), 0.75);
  assert.equal(linePrimaryQuantity({ quantity: 0.75, uom: 'KGS', quantityUom: 'GMS' }, nails, tables), 0.75);
  assert.equal(linePrimaryQuantity({ quantity: 36, uom: 'SQF', length: 6, width: 3, dimUnit: 'ft' }, tables.Item[0], tables), 2);
  assert.equal(linePrimaryQuantity({ quantity: 40, uom: 'BOX' }, screws, tables), 0);
});

test('legacy item names match only unique catalog items, and invalid line data cannot hide valid movements', () => {
  const tables = fixture();
  tables.SaleInvoice = [sale({ itemsJson: JSON.stringify([{ itemName: '  PLY ', quantity: 2 }]) }), sale({ id: 'malformed', itemsJson: '{broken' })];
  assert.equal(stockBalances(tables)[0].closingQty, 8);
  tables.Item.push({ ...tables.Item[0], id: 'ply-duplicate' });
  assert.equal(stockBalances(tables)[0].closingQty, 10);
  assert.equal(stockBalances(tables)[1].closingQty, 10);
});

test('tax and round-off postings keep trial balance balanced; revenue excludes GST', async () => {
  const tables = fixture();
  tables.SaleInvoice = [sale({ taxableValue: 1000, cgst: 90, sgst: 90, invoiceAmount: 1180.5 })];
  tables.PurchaseInvoice = [purchase({ taxableValue: 500, cgst: 45, sgst: 45, invoiceAmount: 590, dueAmount: 590 })];
  const trial = await report(tables, 'type=trial-balance');
  assert.equal(trial.summary.isBalanced, true);
  assert.equal(financialSummary(tables).sales, 1000);
  assert.equal(financialSummary(tables).purchases, 500);
  assert.equal(financialSummary(tables).indirectExpenses, -0.5);
});

test('dashboard period figures are calculated from voucher dates rather than hardcoded placeholders', () => {
  const tables = fixture();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  tables.SaleInvoice = [sale({ invoiceDate: today })];
  tables.PurchaseInvoice = [purchase({ invoiceDate: today })];
  const result = dashboard(tables);
  assert.equal(result.periods.thisMonth.sales, 1000);
  assert.equal(result.periods.thisMonth.purchases, 1200);
  assert.equal(result.periods.lastMonth.sales, 0);
  assert.equal(businessDate('08/12/2026'), '2026-12-08');
  assert.equal(businessDate('31-02-2026'), null);
});

test('existing debit notes and returns retain their accounting effect in the shared reports', async () => {
  const tables = fixture();
  tables.SaleInvoice = [sale()];
  tables.SaleReturn = [{ invoiceDate: '08-12-2026', partyName: 'Customer', taxableValue: 200, invoiceAmount: 200 }];
  tables.DebitNote = [{ debitNoteDate: '08-12-2026', partyName: 'Customer', taxableValue: 40, invoiceAmount: 40 }];
  tables.PurchaseInvoice = [purchase()];
  tables.PurchaseReturn = [{ returnDate: '08-12-2026', supplierName: 'Supplier', taxableValue: 100, totalAmount: 100 }];
  const summary = financialSummary(tables);
  assert.equal(summary.sales, 840);
  assert.equal(summary.purchases, 1100);
  assert.equal(summary.receivables, 840);
  assert.equal(summary.payables, 1100);
  assert.equal((await report(tables, 'type=trial-balance')).summary.isBalanced, true);
});
