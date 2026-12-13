export function getInvoiceCharges(value: unknown): { name: string; amount: number }[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((charge) => {
    if (!charge || typeof charge !== 'object') return [];
    const amount = Number(charge.amount);
    if (!Number.isFinite(amount) || amount === 0) return [];

    // The sales form stores the selected ledger's name in ledgerId.
    const name = typeof charge.ledgerId === 'string' ? charge.ledgerId.trim() : '';
    return [{ name: name || 'Additional Charge', amount }];
  });
}
