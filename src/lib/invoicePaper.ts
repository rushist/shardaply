export const INVOICE_PAPER = {
  A4: { width: 210, height: 297, margin: 5 },
  A5: { width: 148, height: 210, margin: 4 },
  A6: { width: 105, height: 148, margin: 3 },
} as const;

export type InvoicePaperSize = keyof typeof INVOICE_PAPER;

export function invoiceClock(timestamp: string) {
  return timestamp.replace(/^\d{1,2}[-/]\d{1,2}[-/]\d{4}[,\s]+/, '');
}

export function getInvoicePaperSize(size: string | null): InvoicePaperSize {
  return size === 'A4' || size === 'A6' ? size : 'A5';
}
