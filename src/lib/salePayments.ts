export interface SalePayment {
  id?: string;
  date: string;
  amount: number;
  mode: string;
  reference?: string;
  upiId?: string;
}

export const paymentModes = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card'];

export const toPaise = (amount: number) => Math.round(amount * 100);

export function dateInputValue(date: string) {
  const parts = date.trim().split(/[-/]/);
  if (parts.length !== 3) return date;
  const [year, month, day] = parts[0].length === 4 ? parts : parts.reverse();
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

export function todayPaymentDate() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function parseSalePayment(input: unknown): SalePayment | null {
  if (!input || typeof input !== 'object') return null;
  const { id, date, amount, mode, reference, upiId } = input as Partial<SalePayment>;
  if (id !== undefined && (typeof id !== 'string' || !id || id.length > 300)) return null;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsedDate = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) return null;
  if (typeof amount !== 'number' || !Number.isSafeInteger(toPaise(amount)) || amount <= 0 || toPaise(amount) / 100 !== amount) return null;
  if (typeof mode !== 'string' || !mode.trim()) return null;

  return {
    ...(id ? { id } : {}),
    date,
    amount,
    mode: mode.trim(),
    reference: typeof reference === 'string' ? reference.trim() || undefined : undefined,
    upiId: typeof upiId === 'string' ? upiId.trim() || undefined : undefined,
  };
}

interface PaidInvoice {
  id?: string;
  invoiceAmount: number;
  invoiceDate: string;
  paidAmount: number;
  paymentStatus: string;
  paymentMode?: string | null;
  transactionId?: string | null;
  upiId?: string | null;
  paymentsJson?: string | null;
}

export function getSalePayments(sale: PaidInvoice): SalePayment[] {
  if (sale.paymentsJson) {
    const payments = JSON.parse(sale.paymentsJson) as SalePayment[];
    return payments.map((payment, index) => payment.id || !sale.id ? payment : { ...payment, id: `legacy-${sale.id}-${index}` });
  }

  const amount = sale.paidAmount || (sale.paymentStatus === 'Paid' ? sale.invoiceAmount : 0);
  if (amount <= 0) return [];

  return [{
    ...(sale.id ? { id: `legacy-${sale.id}-0` } : {}),
    date: dateInputValue(sale.invoiceDate),
    amount: toPaise(amount) / 100,
    mode: sale.paymentMode || 'Cash',
    reference: sale.transactionId || undefined,
    upiId: sale.upiId || undefined,
  }];
}

export function paymentTotals(invoiceAmount: number, payments: SalePayment[]) {
  const paid = payments.reduce((total, payment) => total + toPaise(payment.amount), 0);
  const due = toPaise(invoiceAmount) - paid;
  return {
    paidAmount: paid / 100,
    dueAmount: Math.max(0, due) / 100,
    paymentStatus: paid === 0 ? 'Unpaid' : due <= 0 ? 'Paid' : 'Partially Paid',
  };
}
