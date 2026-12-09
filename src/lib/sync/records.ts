import { getSalePayments, parseSalePayment, paymentModes, paymentTotals, toPaise, type SalePayment } from '../salePayments';
import type { JsonObject, SyncRecord, SyncTable } from './protocol';
import { syncRecordFields } from './recordFields';

export class SyncValidationError extends Error {}

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, entry]) => entry !== undefined).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function invoicePayments(id: string, data: JsonObject): SalePayment[] {
  if (typeof data.invoiceAmount !== 'number' || typeof data.invoiceDate !== 'string') {
    throw new SyncValidationError('Sales records require an invoice amount and date.');
  }
  if (data.invoiceAmount < 0 || !Number.isSafeInteger(toPaise(data.invoiceAmount))) {
    throw new SyncValidationError('The sales invoice total is invalid.');
  }
  let payments: SalePayment[];
  try {
    payments = getSalePayments({
      invoiceAmount: data.invoiceAmount,
      invoiceDate: data.invoiceDate,
      paidAmount: typeof data.paidAmount === 'number' ? data.paidAmount : 0,
      paymentStatus: typeof data.paymentStatus === 'string' ? data.paymentStatus : 'Unpaid',
      paymentMode: typeof data.paymentMode === 'string' ? data.paymentMode : null,
      transactionId: typeof data.transactionId === 'string' ? data.transactionId : null,
      upiId: typeof data.upiId === 'string' ? data.upiId : null,
      paymentsJson: typeof data.paymentsJson === 'string' ? data.paymentsJson : null,
    });
  } catch {
    throw new SyncValidationError('Sales payment history is invalid.');
  }
  if (!Array.isArray(payments)) throw new SyncValidationError('Sales payment history must be a list.');
  const ids = new Set<string>();
  let paid = 0;
  return payments.map((entry, index) => {
    const payment = parseSalePayment(entry);
    const paymentId = entry?.id || `legacy-${id}-${index}`;
    if (!payment || !paymentModes.includes(payment.mode) || typeof paymentId !== 'string' ||
        paymentId.length > 300 || ids.has(paymentId)) {
      throw new SyncValidationError('Sales receipts require valid dates, amounts, modes, and distinct IDs.');
    }
    paid += toPaise(payment.amount);
    if (!Number.isSafeInteger(paid)) throw new SyncValidationError('The combined sales receipt amount is too large.');
    ids.add(paymentId);
    return { ...payment, id: paymentId };
  });
}

export function normalizeRecordData(table: SyncTable, id: string, data: JsonObject): JsonObject {
  const fields = syncRecordFields[table];
  const normalized: JsonObject = { ...data, id };
  for (const [key, value] of Object.entries(normalized)) {
    const field = fields[key];
    if (!field) throw new SyncValidationError(`Unknown ${table} field ${key}.`);
    if (value === null && field.nullable) continue;
    if (field.type === 'String' && typeof value === 'string') continue;
    if (field.type === 'Boolean' && typeof value === 'boolean') continue;
    if (field.type === 'Float' && typeof value === 'number' && Number.isFinite(value)) continue;
    if (field.type === 'Int' && typeof value === 'number' && Number.isSafeInteger(value)) continue;
    if (field.type === 'DateTime' && typeof value === 'string' && Number.isFinite(Date.parse(value))) continue;
    throw new SyncValidationError(`Invalid ${table} field ${key}.`);
  }
  if (typeof normalized.itemsJson === 'string' && normalized.itemsJson) {
    try {
      const details = JSON.parse(normalized.itemsJson);
      if (!details || typeof details !== 'object') throw new Error('Invalid line details');
    } catch {
      throw new SyncValidationError(`${table} contains invalid item details.`);
    }
  }
  if (table === 'SaleInvoice') {
    const payments = invoicePayments(id, normalized);
    normalized.paymentsJson = stableJson(payments);
    Object.assign(normalized, paymentTotals(normalized.invoiceAmount as number, payments));
    if (payments.length) {
      const latest = payments[payments.length - 1];
      normalized.paymentMode = latest.mode;
      normalized.transactionId = latest.reference || null;
      normalized.upiId = latest.upiId || null;
    }
    if (typeof normalized.itemsJson === 'string' && normalized.itemsJson) {
      const details = JSON.parse(normalized.itemsJson);
      if (!Array.isArray(details)) {
        for (const key of paymentFields) {
          if (Object.hasOwn(details, key) && normalized[key] !== undefined) details[key] = normalized[key];
        }
        normalized.itemsJson = JSON.stringify(details);
      }
    }
  }
  return normalized;
}

export function recordWarning(table: SyncTable, data: JsonObject): string | undefined {
  if (table === 'SaleInvoice' && typeof data.paidAmount === 'number' && typeof data.invoiceAmount === 'number' &&
      toPaise(data.paidAmount) > toPaise(data.invoiceAmount)) {
    return 'Combined receipts exceed the invoice total. Review the payments on both devices.';
  }
  return undefined;
}

export function sameRecordData(left: JsonObject | null, right: JsonObject | null): boolean {
  if (left === null || right === null) return left === right;
  const a = { ...left };
  const b = { ...right };
  delete a.updatedAt;
  delete b.updatedAt;
  return stableJson(a) === stableJson(b);
}

const paymentFields = ['paymentsJson', 'paidAmount', 'dueAmount', 'paymentStatus', 'paymentMode', 'transactionId', 'upiId', 'updatedAt'];

function invoiceFields(data: JsonObject) {
  const fields = { ...data };
  for (const key of paymentFields) delete fields[key];
  if (typeof fields.itemsJson === 'string' && fields.itemsJson) {
    const details = JSON.parse(fields.itemsJson);
    if (details && typeof details === 'object' && !Array.isArray(details)) {
      for (const key of paymentFields) delete details[key];
      fields.itemsJson = details;
    }
  }
  return fields;
}

/** A stale receipt append can merge while conflicting invoice or receipt edits remain reviewable. */
export function mergePaymentAppend(base: SyncRecord, current: SyncRecord, incoming: JsonObject): JsonObject | null {
  if (base.table !== 'SaleInvoice' || !base.data || !current.data || base.deleted || current.deleted) return null;
  if (stableJson(invoiceFields(base.data)) !== stableJson(invoiceFields(incoming))) return null;
  const oldPayments = invoicePayments(base.id, base.data);
  const currentPayments = invoicePayments(base.id, current.data);
  const incomingPayments = invoicePayments(base.id, incoming);
  const currentById = new Map(currentPayments.map((payment) => [payment.id, payment]));
  const incomingById = new Map(incomingPayments.map((payment) => [payment.id, payment]));
  for (const old of oldPayments) {
    if (stableJson(currentById.get(old.id)) !== stableJson(old) || stableJson(incomingById.get(old.id)) !== stableJson(old)) return null;
  }
  for (const payment of incomingPayments) {
    const existing = currentById.get(payment.id);
    if (existing && stableJson(existing) !== stableJson(payment)) return null;
    currentById.set(payment.id, payment);
  }
  const merged = { ...current.data, paymentsJson: JSON.stringify([...currentById.values()]) };
  return normalizeRecordData('SaleInvoice', current.id, merged);
}
