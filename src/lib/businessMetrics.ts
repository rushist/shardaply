import type { JsonObject } from './sync/protocol';
import type { OfflineTables } from './offline/database';
import { getSalePayments, toPaise } from './salePayments';
import type { SaleInvoice } from '../generated/prisma/client';
import { getShortUom } from './units';
import { getFixedUnitFactor, getSecondaryPerPrimary } from './unitConversions';

export type ReportPeriod = { start?: string | null; end?: string | null };
export function businessDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const date = value.trim().replaceAll('/', '-');
  const iso = /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : /^\d{2}-\d{2}-\d{4}$/.test(date) ? date.split('-').reverse().join('-') : '';
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
}
export function inReportPeriod(date: unknown, period: ReportPeriod = {}) {
  const iso = businessDate(date), start = businessDate(period.start), end = businessDate(period.end);
  return !start && !end || Boolean(iso && (!start || iso >= start) && (!end || iso <= end));
}
export function documentLines(value: unknown): JsonObject[] {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    const lines = Array.isArray(parsed) ? parsed : parsed?.items;
    return Array.isArray(lines) ? lines.filter(line => line && typeof line === 'object' && !Array.isArray(line)) : [];
  } catch { return []; }
}
function documentDetails(value: unknown): JsonObject {
  try { const data = typeof value === 'string' ? JSON.parse(value) : value; return data && !Array.isArray(data) && typeof data === 'object' ? data : {}; }
  catch { return {}; }
}
const number = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const money = (value: unknown) => toPaise(number(value));
const key = (value: unknown) => String(value || '').trim().toLowerCase();
const stockUnit = (value: unknown) => {
  const unit = getShortUom(String(value || ''));
  return ['KG', 'KGS', 'KILOGRAM', 'KILOGRAMS'].includes(unit) ? 'KG' : ['GMS', 'GM', 'GRAM', 'GRAMS'].includes(unit) ? 'GMS' : unit;
};

/** Quantity stays in the item's primary unit, independent of the entry/display unit. */
export function linePrimaryQuantity(line: JsonObject, item: JsonObject, tables: OfflineTables) {
  const primary = stockUnit(tables.UnitOfMeasurement.find(unit => unit.id === item.primaryUomId)?.uqc || 'PCS');
  const unit = stockUnit(line.uom || primary);
  const quantity = number(line.quantity);
  if (!unit || unit === primary || ['PCS', 'NOS'].includes(unit) && ['PCS', 'NOS'].includes(primary)) return quantity;
  if (primary === 'KG' && unit === 'GMS') return quantity / 1000;
  if (primary === 'GMS' && unit === 'KG') return quantity * 1000;
  const fixed = getFixedUnitFactor(primary, unit);
  if (fixed) return quantity / fixed;
  if (unit === stockUnit(item.secondaryUom)) {
    let factor = number(line.secondaryPerPrimary) || number(line.sqftPerUnit);
    if (unit === 'SQF' && number(line.length) > 0 && number(line.width) > 0) factor = number(line.length) * number(line.width) / (['in', 'inch'].includes(String(line.dimUnit)) ? 144 : 1);
    factor ||= getSecondaryPerPrimary(primary, unit, number(item.conversionRate), number(item.conversionSecondaryQty));
    return factor > 0 ? quantity / factor : 0;
  }
  return 0;
}

export function stockBalances(tables: OfflineTables, period: ReportPeriod = {}) {
  const start = businessDate(period.start), end = businessDate(period.end);
  const balances = new Map(tables.Item.map(item => [String(item.id), { item, openingQty: number(item.openingStockQty), closingQty: number(item.openingStockQty) }]));
  const names = new Map<string, string[]>();
  for (const item of tables.Item) names.set(key(item.name), [...(names.get(key(item.name)) || []), String(item.id)]);
  for (const [table, direction, dateField] of [
    ['PurchaseInvoice', 1, 'invoiceDate'], ['SaleInvoice', -1, 'invoiceDate'],
    ['SaleReturn', 1, 'invoiceDate'], ['PurchaseReturn', -1, 'returnDate'],
  ] as const) {
    for (const document of tables[table]) {
      const date = businessDate(document[dateField]);
      if (end && (!date || date > end)) continue;
      for (const line of documentLines(document.itemsJson)) {
        const matches = names.get(key(line.itemName));
        const id = line.itemId ? String(line.itemId) : matches?.length === 1 ? matches[0] : '';
        const balance = balances.get(id);
        if (!balance) continue;
        const movement = direction * linePrimaryQuantity(line, balance.item, tables);
        balance.closingQty += movement;
        if (start && date && date < start) balance.openingQty += movement;
      }
    }
  }
  return [...balances.values()].map(({ item, openingQty, closingQty }) => {
    const valuationRate = number(item.purchasePrice) || number(item.openingStockRate);
    return { ...item, id: String(item.id), openingQty: Number(openingQty.toFixed(6)), closingQty: Number(closingQty.toFixed(6)), valuationRate,
      openingValue: openingQty * (number(item.openingStockRate) || valuationRate), stockValue: closingQty * valuationRate };
  });
}

interface Account { id: string; name: string; groupName: string; kind: string; opening: number; movements: { date: string | null; signed: number }[] }
/** Derive postings from saved vouchers and dated receipts; do not mutate ledger balances. */
export function accountBalances(tables: OfflineTables, period: ReportPeriod = {}) {
  const accounts = new Map<string, Account>();
  const classify = (name: string) => /customer|debtor|receivable/i.test(name) ? 'receivable' : /supplier|creditor|payable/i.test(name) ? 'payable' : /cash|bank/i.test(name) ? 'cash' : 'other';
  for (const ledger of tables.Ledger) {
    const group = String(tables.AccountGroup.find(row => row.id === ledger.groupId)?.name || 'Unassigned');
    accounts.set(String(ledger.id), { id: String(ledger.id), name: String(ledger.name), groupName: group, kind: classify(group),
      opening: money(ledger.openingBalance) * (ledger.openingBalanceType === 'Cr' ? -1 : 1), movements: [] });
  }
  const system = (id: string, name: string, groupName: string, kind = 'other') => {
    if (!accounts.has(id)) accounts.set(id, { id, name, groupName, kind, opening: 0, movements: [] });
    return id;
  };
  const party = (name: unknown, kind: 'receivable' | 'payable') => {
    const found = [...accounts.values()].find(account => key(account.name) === key(name));
    return found?.id || system(`party-${kind}-${key(name)}`, String(name || 'Counter Sales'), kind === 'receivable' ? 'Customers' : 'Suppliers', kind);
  };
  const cash = (mode: unknown, details: JsonObject) => {
    const desired = mode === 'Cash' ? /cash/i : /bank/i;
    const candidates = [...accounts.values()].filter(account => account.kind === 'cash' && desired.test(account.groupName));
    const bank = candidates.find(account => account.name === details.bank);
    return bank?.id || (candidates.length === 1 ? candidates[0].id : system(mode === 'Cash' ? 'sys-cash' : 'sys-bank', mode === 'Cash' ? 'Cash' : 'Bank receipts / payments', mode === 'Cash' ? 'Cash' : 'Bank', 'cash'));
  };
  const post = (id: string, date: unknown, signed: number) => { accounts.get(id)!.movements.push({ date: businessDate(date), signed }); };
  const voucher = (row: JsonObject, purchase: boolean, reverse = false) => {
    const date = row.invoiceDate || row.returnDate || row.debitNoteDate;
    const gross = money(row.invoiceAmount ?? row.totalAmount), taxable = money(row.taxableValue);
    const direction = (purchase ? -1 : 1) * (reverse ? -1 : 1);
    const partyId = party(purchase ? row.supplierName : row.partyName, purchase ? 'payable' : 'receivable');
    post(partyId, date, direction * gross);
    const main = system(purchase ? 'sys-purchases' : 'sys-sales', purchase ? 'Purchase Account' : 'Sales Account', purchase ? 'Purchase Accounts' : 'Sales Accounts');
    post(main, date, -direction * taxable);
    let tax = 0;
    for (const field of ['cgst', 'sgst', 'igst'] as const) {
      const amount = money(row[field]); tax += amount;
      if (amount) post(system(`sys-${purchase ? 'input' : 'output'}-${field}`, `${purchase ? 'Input' : 'Output'} ${field.toUpperCase()}`, 'Duties & Taxes'), date, -direction * amount);
    }
    const rounding = gross - taxable - tax;
    if (rounding) post(system('sys-round-off', 'Round Off Account', 'Indirect Expenses'), date, -direction * rounding);
    return partyId;
  };
  for (const sale of tables.SaleInvoice) {
    const partyId = voucher(sale, false);
    for (const receipt of getSalePayments(sale as unknown as SaleInvoice)) {
      post(partyId, receipt.date, -money(receipt.amount));
      post(cash(receipt.mode, documentDetails(sale.itemsJson)), receipt.date, money(receipt.amount));
    }
  }
  for (const purchase of tables.PurchaseInvoice) {
    const partyId = voucher(purchase, true);
    const details = documentDetails(purchase.itemsJson);
    const paid = purchase.paymentStatus === 'Paid' ? money(purchase.invoiceAmount) : Math.max(0, money(purchase.invoiceAmount) - money(purchase.dueAmount));
    if (paid) {
      const date = details.paymentDate || purchase.invoiceDate;
      post(partyId, date, paid);
      post(cash(details.paymentMode || 'Cash', details), date, -paid);
    }
  }
  for (const row of tables.SaleReturn) voucher(row, false, true);
  for (const row of tables.DebitNote) voucher(row, false);
  for (const row of tables.PurchaseReturn) voucher(row, true, true);
  const start = businessDate(period.start), end = businessDate(period.end);
  return [...accounts.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)).map(account => {
    let opening = account.opening, debit = 0, credit = 0;
    for (const movement of account.movements) {
      if (end && (!movement.date || movement.date > end)) continue;
      if (start && movement.date && movement.date < start) opening += movement.signed;
      else if (inReportPeriod(movement.date, period)) { if (movement.signed >= 0) debit += movement.signed; else credit -= movement.signed; }
    }
    const closing = opening + debit - credit;
    return { id: account.id, name: account.name, groupName: account.groupName, kind: account.kind,
      openingDr: Math.max(0, opening) / 100, openingCr: Math.max(0, -opening) / 100, transactionDr: debit / 100, transactionCr: credit / 100,
      closingDr: Math.max(0, closing) / 100, closingCr: Math.max(0, -closing) / 100 };
  });
}

export function financialSummary(tables: OfflineTables, period: ReportPeriod = {}) {
  const sum = (rows: JsonObject[], dateField: string, field: string) => rows.filter(row => inReportPeriod(row[dateField], period)).reduce((total, row) => total + money(row[field]), 0) / 100;
  const stock = stockBalances(tables, period);
  const accounts = accountBalances(tables, period);
  const sales = sum(tables.SaleInvoice, 'invoiceDate', 'taxableValue') - sum(tables.SaleReturn, 'invoiceDate', 'taxableValue') + sum(tables.DebitNote, 'debitNoteDate', 'taxableValue');
  const purchases = sum(tables.PurchaseInvoice, 'invoiceDate', 'taxableValue') - sum(tables.PurchaseReturn, 'returnDate', 'taxableValue');
  const groupBalance = (pattern: RegExp) => accounts.filter(account => pattern.test(account.groupName)).reduce((total, account) => total + (period.start ? account.transactionDr - account.transactionCr : account.closingDr - account.closingCr), 0);
  const openingStock = stock.reduce((total, item) => total + item.openingValue, 0);
  const closingStock = stock.reduce((total, item) => total + item.stockValue, 0);
  const directExpenses = groupBalance(/^direct expense/i);
  const directIncomes = -groupBalance(/^direct income/i);
  const indirectExpenses = groupBalance(/indirect expense/i);
  const indirectIncomes = -groupBalance(/indirect income/i);
  const grossProfit = sales + directIncomes + closingStock - openingStock - purchases - directExpenses;
  return { sales, purchases, openingStock, closingStock, directIncomes, directExpenses, indirectExpenses, indirectIncomes, grossProfit,
    netProfit: grossProfit + indirectIncomes - indirectExpenses,
    receivables: accounts.filter(account => account.kind === 'receivable').reduce((sum, account) => sum + account.closingDr, 0),
    payables: accounts.filter(account => account.kind === 'payable').reduce((sum, account) => sum + account.closingCr, 0),
    cashBank: accounts.filter(account => account.kind === 'cash').reduce((sum, account) => sum + account.closingDr - account.closingCr, 0) };
}
