import { financialSummary } from '../businessMetrics';
import type { Ledger, SaleInvoice, SaleReturn } from '../../generated/prisma/client';
import { dateInputValue, getSalePayments, paymentTotals, toPaise } from '../salePayments';
import { partyNameKey } from '../partyName';
import type { JsonObject } from '../sync/protocol';
import type { OfflineTables } from './database';

export function withRelations(table: 'Item' | 'Ledger' | 'AccountGroup' | 'ItemGroup', row: JsonObject, tables: OfflineTables): JsonObject {
  if (table === 'Item') return { ...row,
    group: tables.ItemGroup.find(group => group.id === row.groupId) || null,
    primaryUom: tables.UnitOfMeasurement.find(unit => unit.id === row.primaryUomId) || null };
  if (table === 'Ledger') return { ...row, group: tables.AccountGroup.find(group => group.id === row.groupId) || null };
  return { ...row, parentGroup: tables[table].find(group => group.id === row.parentGroupId) || null };
}

export function ledgerBalances(tables: OfflineTables) {
  return tables.Ledger.map(ledger => {
    const sales = tables.SaleInvoice.filter(sale => partyNameKey(sale.partyName) === partyNameKey(ledger.name));
    const totalBilled = sales.reduce((sum, sale) => sum + toPaise(Number(sale.invoiceAmount)), 0);
    const totals = sales.map(sale => paymentTotals(Number(sale.invoiceAmount), getSalePayments(sale as unknown as SaleInvoice)));
    const totalPaid = totals.reduce((sum, total) => sum + toPaise(total.paidAmount), 0);
    const totalDue = totals.reduce((sum, total) => sum + toPaise(total.dueAmount), 0);
    const opening = toPaise(Number(ledger.openingBalance)) * (ledger.openingBalanceType === 'Cr' ? -1 : 1);
    const closing = opening + totalBilled - totalPaid;
    return { ...withRelations('Ledger', ledger, tables), totalBilled: totalBilled / 100, totalPaid: totalPaid / 100,
      totalDue: totalDue / 100, invoiceCount: sales.length, closingBalance: Math.abs(closing) / 100, closingBalanceType: closing < 0 ? 'Cr' : 'Dr' };
  });
}

interface StatementEntry {
  id: string; date: string; type: string; voucherNo: string; debit: number; credit: number;
  paymentStatus: string; paymentMode: string; note: string; invoiceId?: string; dueAmount?: number;
}

export function ledgerStatement(id: string, tables: OfflineTables) {
  const ledger = tables.Ledger.find(row => row.id === id || row.name === id) as unknown as Ledger | undefined;
  if (!ledger) return null;
  const group = tables.AccountGroup.find(row => row.id === ledger.groupId);
  const key = partyNameKey(ledger.name);
  const sales = tables.SaleInvoice.filter(row => partyNameKey(row.partyName) === key) as unknown as SaleInvoice[];
  const returns = tables.SaleReturn.filter(row => partyNameKey(row.partyName) === key) as unknown as SaleReturn[];
  const entries: StatementEntry[] = [];
  let totalBilled = 0, totalPaid = 0, totalDue = 0, paidInvoicesCount = 0, unpaidInvoicesCount = 0, partialInvoicesCount = 0;
  for (const sale of sales) {
    const payments = getSalePayments(sale);
    const { paidAmount, dueAmount, paymentStatus } = paymentTotals(sale.invoiceAmount, payments);
    totalBilled += toPaise(sale.invoiceAmount); totalPaid += toPaise(paidAmount); totalDue += toPaise(dueAmount);
    if (paymentStatus === 'Paid') paidInvoicesCount++; else if (paymentStatus === 'Partially Paid') partialInvoicesCount++; else unpaidInvoicesCount++;
    entries.push({ id: `inv-${sale.id}`, invoiceId: sale.id, date: sale.invoiceDate, type: 'Sale Invoice', voucherNo: sale.invoiceNumber,
      debit: sale.invoiceAmount, credit: 0, dueAmount, paymentStatus, paymentMode: paymentStatus === 'Unpaid' ? 'Credit' : '—', note: `Tax Invoice #${sale.invoiceNumber}` });
    payments.forEach((payment, index) => entries.push({ id: `pay-${sale.id}-${index + 1}`, invoiceId: sale.id,
      date: payment.date.split('-').reverse().join('-'), type: 'Payment Received', voucherNo: `RCPT-${sale.invoiceNumber}${index > 0 ? `-${index + 1}` : ''}`,
      debit: 0, credit: payment.amount, paymentStatus: 'Received', paymentMode: payment.mode,
      note: payment.reference ? `Txn: ${payment.reference}${payment.upiId ? ` (${payment.upiId})` : ''}` : `Payment received for Invoice #${sale.invoiceNumber}` }));
  }
  for (const ret of returns) entries.push({ id: `ret-${ret.id}`, date: ret.invoiceDate, type: 'Sale Return', voucherNo: ret.invoiceNumber,
    debit: 0, credit: ret.invoiceAmount, paymentStatus: 'Adjusted', paymentMode: 'Return', note: `Credit against return #${ret.invoiceNumber}` });
  entries.sort((a, b) => dateInputValue(a.date).localeCompare(dateInputValue(b.date)));
  const openingBalance = ledger.openingBalance;
  if (openingBalance !== 0) entries.unshift({ id: 'opening-bal', date: 'Opening', type: 'Opening Balance', voucherNo: '—',
    debit: ledger.openingBalanceType === 'Dr' ? openingBalance : 0, credit: ledger.openingBalanceType === 'Cr' ? openingBalance : 0,
    paymentStatus: '—', paymentMode: '—', note: 'Opening balance brought forward' });
  let balance = 0;
  const transactions = entries.map(entry => { balance += toPaise(entry.debit) - toPaise(entry.credit);
    return { ...entry, runningBalance: Math.abs(balance) / 100, runningBalanceType: balance >= 0 ? 'Dr' : 'Cr' }; });
  return { client: { id: ledger.id, name: ledger.name, groupName: String(group?.name || 'Unassigned'), phone: ledger.phone,
    address: ledger.address, gstin: ledger.gstin, pan: ledger.pan, openingBalance, openingBalanceType: ledger.openingBalanceType },
    summary: { totalBilled: totalBilled / 100, totalPaid: totalPaid / 100, totalDue: totalDue / 100,
      netClosingBalance: Math.abs(balance) / 100, netClosingBalanceType: balance >= 0 ? 'Dr' : 'Cr', totalInvoices: sales.length,
      paidInvoicesCount, unpaidInvoicesCount, partialInvoicesCount, totalReturns: returns.length }, transactions };
}

export function dashboard(tables: OfflineTables) {
  const summary = financialSummary(tables);
  const soldItems = new Map<string, { name: string; quantity: number }>();
  for (const sale of tables.SaleInvoice) {
    try {
      const parsed = JSON.parse(String(sale.itemsJson || '{}'));
      const lines: JsonObject[] = Array.isArray(parsed) ? parsed : parsed.items || [];
      for (const line of lines) {
        const name = typeof line.itemName === 'string' ? line.itemName.trim() : '';
        const quantity = Number(line.quantity);
        if (!name || !Number.isFinite(quantity) || quantity <= 0) continue;
        const key = line.itemId ? `id:${line.itemId}` : `name:${name.toLowerCase()}`;
        soldItems.set(key, { name, quantity: (soldItems.get(key)?.quantity || 0) + quantity });
      }
    } catch { /* A malformed historic line does not hide other sales. */ }
  }
  const rank = (direction: number) => [...soldItems.values()].sort((a, b) => direction * (a.quantity - b.quantity) || a.name.localeCompare(b.name))
    .slice(0, 5).map((item, index) => ({ sr: index + 1, name: item.name, qty: item.quantity.toLocaleString('en-IN', { maximumFractionDigits: 6 }) }));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const [year, month] = today.split('-').map(Number);
  const iso = (y: number, m: number, day: number) => new Date(Date.UTC(y, m - 1, day)).toISOString().slice(0, 10);
  const quarter = Math.floor((month - 1) / 3) * 3 + 1;
  const periods = {
    thisMonth: { start: iso(year, month, 1), end: today },
    lastMonth: { start: iso(year, month - 1, 1), end: iso(year, month, 0) },
    thisQtr: { start: iso(year, quarter, 1), end: today },
    lastQtr: { start: iso(year, quarter - 3, 1), end: iso(year, quarter, 0) },
    thisYear: { start: iso(month >= 4 ? year : year - 1, 4, 1), end: today },
  };
  const periodsData = Object.fromEntries(Object.entries(periods).map(([name, period]) => [name, financialSummary(tables, period)]));
  return { ...summary, periods: periodsData, topSelling: rank(-1), leastSelling: rank(1) };
}
