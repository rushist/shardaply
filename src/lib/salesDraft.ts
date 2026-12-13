export const legacySalesDraftKey = 'sales_draft_invoice';

type DraftScope = { editingInvoiceId?: string | null; fromChallanNumber?: string | null; fromEstimate?: string | null };
type DraftIdentity = DraftScope & { editingInvoiceVersion?: string | null; saleRequestId?: string };

export function salesDraftKey({ editingInvoiceId, fromChallanNumber, fromEstimate }: DraftScope) {
  if (editingInvoiceId) return `sales_draft:edit:${editingInvoiceId}`;
  if (fromChallanNumber) return `sales_draft:challan:${fromChallanNumber}`;
  if (fromEstimate) return `sales_draft:estimate:${fromEstimate}`;
  return 'sales_draft:new';
}

export function removeSalesDraft(storage: Pick<Storage, 'getItem' | 'removeItem'>, key: string, snapshot: string) {
  if (storage.getItem(key) === snapshot) storage.removeItem(key);
}

export function readSalesDraft<T extends DraftIdentity>(
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  scope: DraftScope,
  sales: { id: string; updatedAt: string }[],
) {
  const key = salesDraftKey(scope);
  for (const candidate of [key, legacySalesDraftKey]) {
    try {
      const snapshot = storage.getItem(candidate);
      if (!snapshot) continue;
      const draft = JSON.parse(snapshot) as T | null;
      if (!draft || (!draft.editingInvoiceId && typeof draft.saleRequestId !== 'string') || salesDraftKey(draft) !== key) continue;

      const saved = sales.find(({ id }) => id === (draft.editingInvoiceId || draft.saleRequestId));
      if (saved && (!draft.editingInvoiceId || Date.parse(draft.editingInvoiceVersion || '') !== Date.parse(saved.updatedAt))) {
        // An old edit can still be recovered from storage after a concurrent update.
        // It must never be applied over the current bill or used for a new bill.
        continue;
      }
      return { key: candidate, snapshot, draft };
    } catch {
      // A corrupt entry or unavailable storage should not prevent opening the form.
    }
  }
  return null;
}
