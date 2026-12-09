import type { ChallanLineItem } from './deliveryChallan';

export interface ChallanDraft {
  version: 1;
  requestId: string;
  challanDate: string;
  partyName: string;
  selectedPartyId: string;
  billingAddress: string;
  shippingAddress: string;
  status: string;
  items: ChallanLineItem[];
  updatedAt?: string;
  invoiceTimestamp?: string;
  savedAt: string;
}

export function challanDraftKey(challanId?: string) {
  return `delivery_challan_draft:${challanId || 'new'}`;
}

export function newChallanRequestId() {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `challan-${id}`;
}

export function readChallanDraft(storage: Pick<Storage, 'getItem'>, key: string): ChallanDraft | null {
  try {
    const value = storage.getItem(key);
    if (!value) return null;
    const draft = JSON.parse(value) as Partial<ChallanDraft> | null;
    if (!draft || draft.version !== 1) return null;
    const fields = [
      'requestId', 'challanDate', 'partyName', 'selectedPartyId',
      'billingAddress', 'shippingAddress', 'status', 'savedAt',
    ] as const;
    if (!fields.every((field) => typeof draft[field] === 'string')) return null;
    if (!/^challan-[a-zA-Z0-9-]{8,100}$/.test(draft.requestId!)) return null;
    if (!Array.isArray(draft.items) || !draft.items.every((line) =>
      line && typeof line.id === 'string' && typeof line.itemName === 'string' &&
      (typeof line.quantity === 'number' || typeof line.quantity === 'string') &&
      typeof line.uom === 'string' && typeof line.primaryUom === 'string' &&
      typeof line.secondaryUom === 'string' && typeof line.length === 'number' &&
      typeof line.width === 'number' && (line.dimUnit === 'ft' || line.dimUnit === 'inch')
    )) return null;
    if (draft.updatedAt !== undefined && typeof draft.updatedAt !== 'string') return null;
    return draft as ChallanDraft;
  } catch {
    return null;
  }
}
