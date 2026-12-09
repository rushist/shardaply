import { getPrintedItemName } from './hsn';

export interface ChallanLineItem {
  id: string;
  itemId?: string;
  oneOff?: boolean;
  itemName: string;
  hsnCode?: string;
  hasDimensions?: boolean;
  dimUnit: 'ft' | 'inch';
  length: number;
  width: number;
  quantity: number | string;
  uom: string;
  primaryUom: string;
  secondaryUom: string;
  quantityUnit?: 'secondary';
  secondaryPerPrimary?: number;
  totalSqft: number;
  conversionNote?: string;
}

export interface DeliveryChallan {
  id: string;
  updatedAt: string;
  challanNumber: string;
  challanDate: string;
  partyName: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  status: string;
  itemsJson?: string | null;
  invoiceNumber?: string | null;
  billingStatus?: string;
}

export function skipsChallanDimensions(itemName?: string | null): boolean {
  return /\b(?:nails?|screws?)\b/i.test(itemName ?? '');
}

export interface ChallanPrintItem {
  description: string;
  hsn: string;
  size: string;
  quantity: string;
}

export interface ChallanPrintData {
  challanNumber: string;
  challanDate: string;
  timestamp: string;
  partyName: string;
  billingAddress: string;
  shippingAddress: string;
  invoiceReference?: string | null;
  status?: string;
  transport?: string;
  gstin?: string;
  contact?: string;
  items: readonly ChallanPrintItem[];
}

export function toChallanPrintItem(line: {
  itemName?: string;
  hsnCode?: string;
  length?: number | string;
  width?: number | string;
  dimUnit?: string;
  hasDimensions?: boolean;
  quantity?: number | string;
  uom?: string;
  secondaryUom?: string;
  conversionNote?: string;
}): ChallanPrintItem {
  const skipDimensions = skipsChallanDimensions(line.itemName);
  const hasLength = !skipDimensions && Number(line.length) > 0;
  const hasWidth = line.hasDimensions !== false && Number(line.width) > 0;
  const isChannel = line.secondaryUom === 'IN' || /channel/i.test(line.itemName ?? '');
  const symbol = line.dimUnit === 'inch' ? '″' : '′';
  let size = '';
  if (hasLength && hasWidth) {
    size = `${line.length}${symbol} × ${line.width}${symbol}`;
  } else if (hasLength && isChannel) {
    size = `${line.length}″`;
  }

  return {
    description: (skipDimensions ? line.itemName?.trim() : getPrintedItemName(line)) || '—',
    hsn: line.hsnCode || '',
    size,
    quantity: [line.quantity ?? '', line.uom].filter((part) => part !== '' && part !== undefined).join(' '),
  };
}

export function challanPrintItems(data: ChallanPrintData): readonly ChallanPrintItem[] {
  return data.items.length > 0 ? data.items : [
    { description: `Dispatched goods as per challan #${data.challanNumber}`, hsn: '', size: '', quantity: '1 Lot' },
  ];
}

export const CHALLAN_DELIVERY_TERMS = [
  'Certified that the above mentioned materials/goods are dispatched as per order specification.',
  'Please count and inspect materials thoroughly at the time of unloading.',
  'Shortage, transit breakage or damage must be endorsed on this copy immediately.',
];
