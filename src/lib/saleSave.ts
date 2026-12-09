import type { SaleInvoice } from '../generated/prisma/client';
import { dateInputValue, getSalePayments, type SalePayment } from './salePayments';

export class SaleSaveError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}
export const newSaleRequestId = () => `sale-${globalThis.crypto.randomUUID()}`;
export function saleRequestId(body: { createOnly?: unknown; requestId?: unknown }) {
  if (body.createOnly !== true) return undefined;
  if (typeof body.requestId !== 'string' || !/^sale-[a-zA-Z0-9-]{8,100}$/.test(body.requestId)) {
    throw new SaleSaveError('Reload the sales form before creating a new bill. Your draft is kept.', 400);
  }
  return body.requestId;
}
export function assertSaleVersion(saved: { updatedAt?: unknown }, expected: unknown) {
  const version = typeof expected === 'string' ? Date.parse(expected) : NaN;
  if (!Number.isFinite(version) || version !== new Date(saved.updatedAt as string | Date).getTime()) {
    throw new SaleSaveError('This invoice changed since you opened it. Your draft is kept. Reopen the latest invoice before saving.');
  }
}
export function nextRecordTime(previous?: unknown): string {
  return new Date(Math.max(Date.now(), (previous ? new Date(previous as string | Date).getTime() : 0) + 1)).toISOString();
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
function details(value: unknown) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
      const rest = { ...parsed };
      delete rest.invoiceTimestamp;
      delete rest.invoiceTime;
      return canonical(rest);
    }
    return canonical(parsed ?? null);
  } catch { return canonical(value); }
}
/** A recovered create never overwrites a bill if the form changed after a lost response. */
export function assertSaleReplay(saved: Record<string, unknown>, body: Record<string, unknown>) {
  const numbers = ['taxableValue', 'cgst', 'sgst', 'igst', 'roundOff', 'invoiceAmount'];
  const receipts = getSalePayments(saved as unknown as SaleInvoice);
  const samePayment = (a: SalePayment, b: Partial<SalePayment>) => a.date === b.date && a.amount === b.amount && a.mode === b.mode &&
    (a.reference || '') === (b.reference || '') && (a.upiId || '') === (b.upiId || '');
  const initialAmount = Number(body.paidAmount) || (body.paymentStatus === 'Paid' ? Number(body.invoiceAmount) : 0);
  const initialMatches = initialAmount <= 0 || receipts.some(receipt => samePayment(receipt, {
    amount: initialAmount, date: String(body.paymentDate || dateInputValue(String(body.invoiceDate))), mode: String(body.paymentMode || 'Cash'),
    reference: String(body.transactionId || ''), upiId: String(body.upiId || ''),
  }));
  const additionalMatches = body.additionalPayments === undefined || Array.isArray(body.additionalPayments) && body.additionalPayments.every(payment =>
    payment && typeof payment === 'object' && receipts.some(receipt => receipt.id === payment.id && samePayment(receipt, payment)));
  if (saved.invoiceDate !== body.invoiceDate || saved.partyName !== (body.partyName || 'Counter Sales') ||
      !initialMatches || !additionalMatches || numbers.some(key => Number(saved[key] || 0) !== Number(body[key] || 0)) || details(saved.itemsJson) !== details(body.itemsJson)) {
    throw new SaleSaveError(`This draft was already saved as invoice #${saved.invoiceNumber}. Your latest draft is kept. Open that invoice to edit it.`);
  }
}
