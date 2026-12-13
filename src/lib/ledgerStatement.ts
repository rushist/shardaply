import prisma from '@/lib/prisma';
import { dateInputValue, getSalePayments, paymentTotals, toPaise } from './salePayments';
import { matchingPartyNames } from './partyName';

interface StatementEntry {
  id: string;
  date: string;
  type: string;
  voucherNo: string;
  debit: number;
  credit: number;
  paymentStatus: string;
  paymentMode: string;
  note: string;
  invoiceId?: string;
  dueAmount?: number;
}

export async function getLedgerStatement(id: string) {
  const ledger = await prisma.ledger.findUnique({ where: { id }, include: { group: true } }) ??
    await prisma.ledger.findUnique({ where: { name: id }, include: { group: true } });
  if (!ledger) return null;

  const [sales, returns] = await Promise.all([
    prisma.saleInvoice.findMany({ distinct: ['partyName'], select: { partyName: true } }).then((names) =>
      prisma.saleInvoice.findMany({ where: { partyName: { in: matchingPartyNames(names, ledger.name) } }, orderBy: { createdAt: 'asc' } })),
    prisma.saleReturn.findMany({ distinct: ['partyName'], select: { partyName: true } }).then((names) =>
      prisma.saleReturn.findMany({ where: { partyName: { in: matchingPartyNames(names, ledger.name) } }, orderBy: { createdAt: 'asc' } })),
  ]);

  const entries: StatementEntry[] = [];
  let totalBilled = 0;
  let totalPaid = 0;
  let totalDue = 0;
  let paidInvoicesCount = 0;
  let unpaidInvoicesCount = 0;
  let partialInvoicesCount = 0;

  for (const sale of sales) {
    const payments = getSalePayments(sale);
    const { paidAmount, dueAmount, paymentStatus } = paymentTotals(sale.invoiceAmount, payments);
    totalBilled += toPaise(sale.invoiceAmount);
    totalPaid += toPaise(paidAmount);
    totalDue += toPaise(dueAmount);

    if (paymentStatus === 'Paid') paidInvoicesCount++;
    else if (paymentStatus === 'Partially Paid') partialInvoicesCount++;
    else unpaidInvoicesCount++;

    entries.push({
      id: `inv-${sale.id}`,
      invoiceId: sale.id,
      date: sale.invoiceDate,
      type: 'Sale Invoice',
      voucherNo: sale.invoiceNumber,
      debit: sale.invoiceAmount,
      credit: 0,
      dueAmount,
      paymentStatus,
      paymentMode: paymentStatus === 'Unpaid' ? 'Credit' : '—',
      note: `Tax Invoice #${sale.invoiceNumber}`,
    });

    payments.forEach((payment, index) => {
      entries.push({
        id: `pay-${sale.id}-${index + 1}`,
        invoiceId: sale.id,
        date: payment.date.split('-').reverse().join('-'),
        type: 'Payment Received',
        voucherNo: `RCPT-${sale.invoiceNumber}${index > 0 ? `-${index + 1}` : ''}`,
        debit: 0,
        credit: payment.amount,
        paymentStatus: 'Received',
        paymentMode: payment.mode,
        note: payment.reference
          ? `Txn: ${payment.reference}${payment.upiId ? ` (${payment.upiId})` : ''}`
          : `Payment received for Invoice #${sale.invoiceNumber}`,
      });
    });
  }

  for (const ret of returns) {
    entries.push({
      id: `ret-${ret.id}`,
      date: ret.invoiceDate,
      type: 'Sale Return',
      voucherNo: ret.invoiceNumber,
      debit: 0,
      credit: ret.invoiceAmount,
      paymentStatus: 'Adjusted',
      paymentMode: 'Return',
      note: `Credit against return #${ret.invoiceNumber}`,
    });
  }

  entries.sort((a, b) => dateInputValue(a.date).localeCompare(dateInputValue(b.date)));
  const openingBalance = ledger.openingBalance;
  if (openingBalance !== 0) {
    entries.unshift({
      id: 'opening-bal',
      date: 'Opening',
      type: 'Opening Balance',
      voucherNo: '—',
      debit: ledger.openingBalanceType === 'Dr' ? openingBalance : 0,
      credit: ledger.openingBalanceType === 'Cr' ? openingBalance : 0,
      paymentStatus: '—',
      paymentMode: '—',
      note: 'Opening balance brought forward',
    });
  }

  let balance = 0;
  const transactions = entries.map((entry) => {
    balance += toPaise(entry.debit) - toPaise(entry.credit);
    return {
      ...entry,
      runningBalance: Math.abs(balance) / 100,
      runningBalanceType: balance >= 0 ? 'Dr' : 'Cr',
    };
  });

  return {
    client: {
      id: ledger.id,
      name: ledger.name,
      groupName: ledger.group.name,
      phone: ledger.phone,
      address: ledger.address,
      gstin: ledger.gstin,
      pan: ledger.pan,
      openingBalance,
      openingBalanceType: ledger.openingBalanceType,
    },
    summary: {
      totalBilled: totalBilled / 100,
      totalPaid: totalPaid / 100,
      totalDue: totalDue / 100,
      netClosingBalance: Math.abs(balance) / 100,
      netClosingBalanceType: balance >= 0 ? 'Dr' : 'Cr',
      totalInvoices: sales.length,
      paidInvoicesCount,
      unpaidInvoicesCount,
      partialInvoicesCount,
      totalReturns: returns.length,
    },
    transactions,
  };
}

export type LedgerStatement = NonNullable<Awaited<ReturnType<typeof getLedgerStatement>>>;
