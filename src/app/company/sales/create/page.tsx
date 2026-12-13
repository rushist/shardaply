'use client';

import React, { Suspense, useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Plus,
  Trash2,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Barcode,
  Edit,
  AlertTriangle,
  X,
  Calculator,
  FileText,
  Bookmark,
  Truck,
  Search,
  Undo2,
  Redo2,
  Copy,
  HelpCircle,
  Volume2,
  VolumeX,
  Eye,
  Keyboard,
  Check,
  MessageCircle,
  Download,
} from 'lucide-react';
import { getShortUom } from '@/lib/units';
import { newSaleRequestId } from '@/lib/saleSave';
import { getConfiguredItemUnits, getSalesItemUnitDefaults, reconcileCountUnitDraftLine, reconcileCountUnitQuantity, reconcilePrimaryOnlyDraftLine } from '@/lib/itemUnits';
import { getConvertedLineAmount, getFixedUnitFactor, getSecondaryPerPrimary, getUnitConversionLabel } from '@/lib/unitConversions';
import { getSalesPriceUnitSuffix, getSalesQuantityDisplay, getSalesQuantityEquivalent, getSalesQuantityOptions, getSalesUnitPriceDisplay, getSalesUnitPriceField, isNailWeightLine, parseNailDotQuantity, salesQuantityToPrimary, type SalesQuantityUom } from '@/lib/salesQuantity';
import { getDefaultHsnCode, COMMON_HSN_CODES, getPrintedItemName } from '@/lib/hsn';
import { skipsChallanDimensions, toChallanPrintItem } from '@/lib/deliveryChallan';
import DeliveryChallanPreview from '@/components/DeliveryChallanPreview';
import CatalogItemInput from '@/components/CatalogItemInput';
import { toggleHighContrast, useHighContrast } from '@/components/HighContrast';
import { MobileItemActions, MobileItemSummary, useMobileItemRow } from '@/components/MobileItemRow';
import { InvoicePaper, InvoicePaperSelector } from '@/components/InvoicePaper';
import { invoiceClock, type InvoicePaperSize } from '@/lib/invoicePaper';
import { getSalePayments, parseSalePayment, paymentModes, todayPaymentDate, toPaise, type SalePayment } from '@/lib/salePayments';
import { getInvoiceCharges } from '@/lib/invoiceCharges';
import { formatPartyName, partyNameKey } from '@/lib/partyName';
import { readSalesDraft, removeSalesDraft, salesDraftKey } from '@/lib/salesDraft';

// Get today's date formatted as DD-MM-YYYY in Indian Standard Time (IST)
const getTodayIstDate = (): string => {
  const d = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(d);
    const day = parts.find((p) => p.type === 'day')?.value || String(d.getDate()).padStart(2, '0');
    const month = parts.find((p) => p.type === 'month')?.value || String(d.getMonth() + 1).padStart(2, '0');
    const year = parts.find((p) => p.type === 'year')?.value || String(d.getFullYear());
    return `${day}-${month}-${year}`;
  } catch (e) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
};

// Format timestamp in Indian Standard Time (IST)
const getIstTimestamp = (dateInput?: Date | string | null): string => {
  const d = dateInput ? new Date(dateInput) : new Date();
  const validDate = isNaN(d.getTime()) ? new Date() : d;
  try {
    const parts = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).formatToParts(validDate);

    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const day = getPart('day');
    const month = getPart('month');
    const year = getPart('year');
    const hour = getPart('hour');
    const minute = getPart('minute');
    const second = getPart('second');
    const dayPeriod = (getPart('dayPeriod') || '').toUpperCase();

    return `${day}-${month}-${year} ${hour}:${minute}:${second} ${dayPeriod} IST`;
  } catch (e) {
    return new Date().toLocaleString('en-IN') + ' IST';
  }
};

// Convert numeric amount into Indian Currency Words (e.g. Rupees Twelve Thousand...)
const numberToWords = (num: number): string => {
  if (!num || isNaN(num) || num <= 0) return 'Rupees Zero Only';
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const convertLessThanOneThousand = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return a[n];
    const digit = n % 10;
    return b[Math.floor(n / 10)] + (digit ? ' ' + a[digit] : '');
  };

  const integerPart = Math.floor(Math.abs(num));
  const paisePart = Math.round((Math.abs(num) - integerPart) * 100);

  let str = '';
  const crore = Math.floor(integerPart / 10000000);
  let rem = integerPart % 10000000;
  const lakh = Math.floor(rem / 100000);
  rem = rem % 100000;
  const thousand = Math.floor(rem / 1000);
  rem = rem % 1000;
  const hundred = Math.floor(rem / 100);
  rem = rem % 100;

  if (crore > 0) {
    str += (crore < 100 ? convertLessThanOneThousand(crore) : numberToWords(crore).replace(' Rupees Only', '')) + ' Crore ';
  }
  if (lakh > 0) {
    str += convertLessThanOneThousand(lakh) + ' Lakh ';
  }
  if (thousand > 0) {
    str += convertLessThanOneThousand(thousand) + ' Thousand ';
  }
  if (hundred > 0) {
    str += a[hundred] + ' Hundred ';
  }
  if (rem > 0) {
    str += convertLessThanOneThousand(rem) + ' ';
  }

  str = str.trim() || 'Zero';
  str = 'Rupees ' + str;

  if (paisePart > 0) {
    str += ' and ' + convertLessThanOneThousand(paisePart) + ' Paise';
  }
  return str + ' Only';
};

// Exact YouTube SVG from Add Sale _ HisabKitab.html
const HisabKitabYouTubeSvg = () => (
  <svg width="23" height="24" viewBox="0 0 23 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M21.0818 6.81137C20.8513 5.95032 20.1746 5.27367 19.3136 5.04318C17.7545 4.625 11.5 4.625 11.5 4.625C11.5 4.625 5.24547 4.625 3.68636 5.04318C2.82532 5.27367 2.14867 5.95032 1.91818 6.81137C1.5 8.37047 1.5 11.6253 1.5 11.6253C1.5 11.6253 1.5 14.8802 1.91818 16.4393C2.14867 17.3004 2.82532 17.977 3.68636 18.2075C5.24547 18.6257 11.5 18.6257 11.5 18.6257C11.5 18.6257 17.7545 18.6257 19.3136 18.2075C20.1746 17.977 20.8513 17.3004 21.0818 16.4393C21.5 14.8802 21.5 11.6253 21.5 11.6253C21.5 11.6253 21.4983 8.37047 21.0818 6.81137Z"
      fill="#FF0000"
    />
    <path d="M9.49805 14.6253L14.694 11.6257L9.49805 8.62598V14.6253Z" fill="white" />
  </svg>
);

// Exact Configuration Gear SVG from Add Sale _ HisabKitab.html
const HisabKitabGearSvg = () => (
  <svg width="21" height="20" viewBox="0 0 23 22" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M11.5001 13.8753C13.0879 13.8753 14.3751 12.5881 14.3751 11.0003C14.3751 9.41251 13.0879 8.12533 11.5001 8.12533C9.91226 8.12533 8.62508 9.41251 8.62508 11.0003C8.62508 12.5881 9.91226 13.8753 11.5001 13.8753Z"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M17.9471 13.614C17.8311 13.8767 17.7965 14.1682 17.8477 14.4508C17.899 14.7335 18.0337 14.9942 18.2346 15.1996L18.2868 15.2518C18.4488 15.4137 18.5773 15.6058 18.665 15.8174C18.7527 16.0289 18.7979 16.2556 18.7979 16.4846C18.7979 16.7136 18.7527 16.9403 18.665 17.1519C18.5773 17.3634 18.4488 17.5555 18.2868 17.7174C18.125 17.8794 17.9328 18.0079 17.7213 18.0956C17.5098 18.1833 17.283 18.2284 17.0541 18.2284C16.8251 18.2284 16.5983 18.1833 16.3868 18.0956C16.1753 18.0079 15.9831 17.8794 15.8213 17.7174L15.769 17.6651C15.5637 17.4643 15.3029 17.3295 15.0203 17.2783C14.7377 17.227 14.4462 17.2616 14.1834 17.3776C13.9257 17.488 13.706 17.6714 13.5512 17.9051C13.3964 18.1389 13.3133 18.4128 13.3122 18.6931V18.8412C13.3122 19.3034 13.1286 19.7465 12.8019 20.0733C12.4751 20.4001 12.0319 20.5837 11.5698 20.5837C11.1077 20.5837 10.6645 20.4001 10.3377 20.0733C10.0109 19.7465 9.82735 19.3034 9.82735 18.8412V18.7628C9.82061 18.4745 9.72727 18.1948 9.55947 17.9602C9.39166 17.7256 9.15716 17.5469 8.88645 17.4473C8.62367 17.3313 8.33219 17.2967 8.04957 17.348C7.76695 17.3992 7.50617 17.5339 7.30084 17.7348L7.24857 17.7871C7.08674 17.9491 6.89457 18.0776 6.68305 18.1653C6.47152 18.253 6.24478 18.2981 6.0158 18.2981C5.78682 18.2981 5.56008 18.253 5.34856 18.1653C5.13703 18.0776 4.94486 17.9491 4.78304 17.7871C4.62103 17.6252 4.49251 17.4331 4.40483 17.2215C4.31714 17.01 4.27201 16.7833 4.27201 16.5543C4.27201 16.3253 4.31714 16.0986 4.40483 15.8871C4.49251 15.6755 4.62103 15.4834 4.78304 15.3215L4.83531 15.2693C5.03616 15.0639 5.17089 14.8032 5.22213 14.5205C5.27337 14.2379 5.23878 13.9464 5.12281 13.6837C5.01237 13.426 4.829 13.2062 4.59526 13.0514C4.36152 12.8966 4.08762 12.8136 3.80728 12.8124H3.65917C3.19705 12.8124 2.75386 12.6289 2.42709 12.3021C2.10032 11.9753 1.91675 11.5321 1.91675 11.07C1.91675 10.6079 2.10032 10.1647 2.42709 9.83794C2.75386 9.51118 3.19705 9.3276 3.65917 9.3276H3.73758C4.02595 9.32085 4.30562 9.22751 4.54023 9.05971C4.77484 8.89191 4.95355 8.65741 5.05311 8.38669C5.16908 8.12392 5.20368 7.83243 5.15243 7.54981C5.10119 7.2672 4.96646 7.00641 4.76561 6.80108L4.71334 6.74881C4.55133 6.58699 4.42282 6.39482 4.33513 6.18329C4.24744 5.97176 4.20231 5.74503 4.20231 5.51605C4.20231 5.28706 4.24744 5.06033 4.33513 4.8488C4.42282 4.63727 4.55133 4.4451 4.71334 4.28328C4.87516 4.12128 5.06733 3.99276 5.27886 3.90507C5.49039 3.81738 5.71712 3.77225 5.9461 3.77225C6.17509 3.77225 6.40182 3.81738 6.61335 3.90507C6.82488 3.99276 7.01705 4.12128 7.17887 4.28328L7.23114 4.33555C7.43647 4.5364 7.69725 4.67113 7.97987 4.72238C8.26249 4.77362 8.55398 4.73902 8.81675 4.62305H8.88645C9.14412 4.51262 9.36388 4.32924 9.51868 4.0955C9.67347 3.86177 9.75654 3.58787 9.75766 3.30752V3.15942C9.75766 2.6973 9.94123 2.2541 10.268 1.92734C10.5948 1.60057 11.038 1.41699 11.5001 1.41699C11.9622 1.41699 12.4054 1.60057 12.7322 1.92734C13.0589 2.2541 13.2425 2.6973 13.2425 3.15942V3.23783C13.2436 3.51817 13.3267 3.79207 13.4815 4.02581C13.6363 4.25954 13.856 4.44292 14.1137 4.55336C14.3765 4.66933 14.668 4.70392 14.9506 4.65268C15.2332 4.60143 15.494 4.4667 15.6993 4.26586L15.7516 4.21358C15.9134 4.05158 16.1056 3.92306 16.3171 3.83537C16.5286 3.74769 16.7554 3.70255 16.9844 3.70255C17.2133 3.70255 17.4401 3.74769 17.6516 3.83537C17.8631 3.92306 18.0553 4.05158 18.2171 4.21358C18.3791 4.37541 18.5077 4.56758 18.5953 4.7791C18.683 4.99063 18.7282 5.21737 18.7282 5.44635C18.7282 5.67533 18.683 5.90207 18.5953 6.11359C18.5077 6.32512 18.3791 6.51729 18.2171 6.67911L18.1649 6.73139C17.964 6.93671 17.8293 7.1975 17.778 7.48012C17.7268 7.76273 17.7614 8.05422 17.8774 8.31699V8.38669C17.9878 8.64437 18.1712 8.86413 18.4049 9.01892C18.6386 9.17372 18.9125 9.25678 19.1929 9.2579H19.341C19.8031 9.2579 20.2463 9.44148 20.5731 9.76825C20.8998 10.095 21.0834 10.5382 21.0834 11.0003C21.0834 11.4624 20.8998 11.9056 20.5731 12.2324C20.2463 12.5592 19.8031 12.7428 19.341 12.7428H19.2626C18.9822 12.7439 18.7083 12.8269 18.4746 12.9817C18.2409 13.1365 18.0575 13.3563 17.9471 13.614Z"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

// Exact GSTR-1 Printer/Report SVG from Add Sale _ HisabKitab.html
const GstrReportIconSvg = () => (
  <svg
    viewBox="0 0 30 29"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-[26px] h-[25px] shrink-0"
  >
    <path
      opacity="0.5"
      d="M23.4 7.75V5.32C23.4 3.80786 23.4 3.05179 23.0948 2.47423C22.8264 1.96619 22.398 1.55314 21.8712 1.29428C21.2722 1 20.4881 1 18.92 1H11.08C9.51185 1 8.72778 1 8.12883 1.29428C7.60197 1.55314 7.17363 1.96619 6.90518 2.47423C6.6 3.05179 6.6 3.80786 6.6 5.32V7.75M6.6 22.6C5.29804 22.6 4.64706 22.6 4.11296 22.462C2.66357 22.0875 1.53147 20.9958 1.14311 19.5982C1 19.0832 1 18.4555 1 17.2V14.23C1 11.9618 1 10.8277 1.45777 9.96134C1.86044 9.19928 2.50296 8.57971 3.29324 8.19142C4.19167 7.75 5.36778 7.75 7.72 7.75H22.28C24.6322 7.75 25.8083 7.75 26.7068 8.19142C27.497 8.57971 28.1396 9.19928 28.5422 9.96134C29 10.8277 29 11.9618 29 14.23V17.2C29 18.4555 29 19.0832 28.8569 19.5982C28.4685 20.9958 27.3364 22.0875 25.887 22.462C25.3529 22.6 24.702 22.6 23.4 22.6M19.2 12.475H23.4M11.08 28H18.92C20.4881 28 21.2722 28 21.8712 27.7057C22.398 27.4469 22.8264 27.0338 23.0948 26.5258C23.4 25.9482 23.4 25.1921 23.4 23.68V21.52C23.4 20.0079 23.4 19.2518 23.0948 18.6742C22.8264 18.1662 22.398 17.7531 21.8712 17.4943C21.2722 17.2 20.4881 17.2 18.92 17.2H11.08C9.51185 17.2 8.72778 17.2 8.12883 17.4943C7.60197 17.7531 7.17363 18.1662 6.90518 18.6742C6.6 19.2518 6.6 20.0079 6.6 21.52V23.68C6.6 25.1921 6.6 25.9482 6.90518 26.5258C7.17363 27.0338 7.60197 27.4469 8.12883 27.7057C8.72778 28 9.51185 28 11.08 28Z"
      stroke="black"
      strokeWidth="1.83333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

interface LedgerOption {
  id: string;
  name: string;
  phone?: string | null;
  gstin?: string | null;
  address?: string | null;
  group?: { id: string; name: string };
}

interface ItemOption {
  id: string;
  name: string;
  groupId?: string;
  group?: { id: string; name: string };
  primaryUomId: string;
  primaryUom?: { name: string; uqc: string };
  secondaryUom?: string | null;
  conversionRate?: number | null;
  conversionSecondaryQty?: number | null;
  primaryUomPrice?: number | null;
  secondaryUomPrice?: number | null;
  customLengthDefault?: string | null;
  customWidthDefault?: string | null;
  customPcsDefault?: string | null;
  mrp: number;
  gstRate: number;
  isGstApplicable: boolean;
  hsnCode?: string | null;
  incomeLedger?: string | null;
}

interface LineItem {
  id: string;
  itemId: string;
  itemName: string;
  hsnCode?: string;
  ledgerId: string;
  ledgerName: string;
  uom: string; // Primary UOM shortform (mostly PCS)
  secondaryUom: string; // Secondary UOM shortform (e.g. SQF, BTL) or '' when none
  dimUnit?: 'ft' | 'inch'; // 'inch' for Doors, 'ft' for Plywood
  length: number;
  width: number;
  sqftPerUnit: number; // Secondary units per 1 Primary unit (only when secondaryUom is given)
  quantity: number;
  quantityUom?: SalesQuantityUom;
  totalSqft: number; // Total secondary quantity (only when secondaryUom is given)
  ratePerSqft: number; // Rate per secondary unit (only when secondaryUom is given)
  unitPrice: number; // Rate per 1 primary unit
  priceOfQuantity: number; // Quantity * unitPrice
  discountType: 'flat' | 'percentage';
  discountValue: number;
  discountAmount: number;
  gstRate: number;
  total: number;
  conversionNote?: string;
}

interface AdditionalCharge {
  ledgerId: string;
  type: 'flat' | 'percentage';
  value: number;
  amount: number;
}

interface AddLessCharge {
  ledgerId: string;
  type: 'flat' | 'percentage';
  value: number;
  includeInAssessable: boolean;
  affectGstr1: boolean;
  amount: number;
}

interface SaleConfig {
  show_estimate_Or_Quotaion: boolean;
  show_sale_order: boolean;
  show_delivery_challan: boolean;
  show_purchase_order_number_and_date: boolean;
  show_credit_period: boolean;
  show_phone_number: boolean;
  show_shipping_address: boolean;
  show_hsn_sac_code: boolean;
  show_description: boolean;
  show_discount_1: boolean;
  show_gst_rate: boolean;
  show_terms_and_conditions: boolean;
  show_notes: boolean;
  show_upload_document: boolean;
  show_bank_details: boolean;
  qtyDecimalPlaces: number;
  rateDecimalPlaces: number;
}

const createEmptyLineItem = (
  ledger = 'Sale',
  discountType: 'flat' | 'percentage' = 'flat',
  discountValue = 0,
  gstRate = 0
): LineItem => ({
  id: String(Date.now() + Math.random()),
  itemId: '',
  itemName: '',
  hsnCode: '',
  ledgerId: ledger,
  ledgerName: ledger,
  uom: 'PCS', // Default Primary UOM is PCS (shortform)
  secondaryUom: '', // Empty unless the selected item has a secondary unit!
  dimUnit: 'ft',
  length: 0,
  width: 0,
  sqftPerUnit: 0,
  quantity: 1,
  totalSqft: 0,
  ratePerSqft: 0,
  unitPrice: 0,
  priceOfQuantity: 0,
  discountType,
  discountValue,
  discountAmount: 0,
  gstRate,
  total: 0,
  conversionNote: undefined,
});

function getSavedGstRate(invoice: { taxableValue: number; cgst: number; sgst: number; igst: number }) {
  if (invoice.taxableValue <= 0) return 0;
  const taxInPaise = Math.round((invoice.cgst + invoice.sgst + invoice.igst) * 100);
  const rate = taxInPaise / invoice.taxableValue;
  const wholeRate = Math.round(rate);
  // Prefer the whole rate when it reproduces the saved tax to the paisa.
  return Math.round(invoice.taxableValue * wholeRate) === taxInPaise ? wholeRate : rate;
}

export default function CreateSalePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-zinc-700">Loading invoice…</p>}>
      <SalesEditorRoute />
    </Suspense>
  );
}

function SalesEditorRoute() {
  const params = useSearchParams();
  const key = salesDraftKey({ editingInvoiceId: params.get('edit') || params.get('id'), fromChallanNumber: params.get('fromChallan'), fromEstimate: params.get('fromEstimate') });
  return <SalesEditor key={key} />;
}

function SalesEditor() {
  const router = useRouter();

  // Dynamic reference lists from database
  const [parties, setParties] = useState<LedgerOption[]>([]);
  const [items, setItems] = useState<ItemOption[]>([]);
  const [allLedgers, setAllLedgers] = useState<LedgerOption[]>([]);
  const [bankLedgers, setBankLedgers] = useState<LedgerOption[]>([]);
  const [salesList, setSalesList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [invoiceLoadError, setInvoiceLoadError] = useState('');

  // Invoice Details
  const [invoiceNumber, setInvoiceNumber] = useState('1');
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [editingInvoiceVersion, setEditingInvoiceVersion] = useState<string | null>(null);
  const [saleRequestId, setSaleRequestId] = useState(newSaleRequestId);
  const [invoiceDate, setInvoiceDate] = useState<string>(() => getTodayIstDate());
  const [creditPeriod, setCreditPeriod] = useState('');
  const [poNumber, setPoNumber] = useState('');
  const [poDate, setPoDate] = useState('');
  const [partyPhone, setPartyPhone] = useState('');

  // Party Details
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [unlistedPartyName, setUnlistedPartyName] = useState('');
  const invoicePartyName = parties.find((party) => party.id === selectedPartyId)?.name || unlistedPartyName || 'Counter Sales';
  const [gstin, setGstin] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [editingBillingAddress, setEditingBillingAddress] = useState(false);

  // Mode & Global Table Header Controls
  const [invoiceMode, setInvoiceMode] = useState<'item' | 'accounting'>('item');
  const [globalLedger, setGlobalLedger] = useState('');
  const [globalDiscountType, setGlobalDiscountType] = useState<'flat' | 'percentage'>('flat');
  const [globalDiscountValue, setGlobalDiscountValue] = useState<string>('');

  // Sale Configuration matching window.__BOOT_CONFIG__ in Add Sale _ HisabKitab.html
  const [saleConfig, setSaleConfig] = useState<SaleConfig>({
    show_estimate_Or_Quotaion: false,
    show_sale_order: false,
    show_delivery_challan: false,
    show_purchase_order_number_and_date: false,
    show_credit_period: false,
    show_phone_number: false,
    show_shipping_address: false,
    show_hsn_sac_code: true,
    show_description: false,
    show_discount_1: true,
    show_gst_rate: false,
    show_terms_and_conditions: false,
    show_notes: false,
    show_upload_document: true,
    show_bank_details: true,
    qtyDecimalPlaces: 2,
    rateDecimalPlaces: 2,
  });

  // Dynamic Line Items (Starts with Primary UOM = PCS and Secondary UOM empty)
  const [lineItems, setLineItems] = useState<LineItem[]>([createEmptyLineItem()]);
  const [quantityInputs, setQuantityInputs] = useState<Record<string, { text: string; quantity: string | number; itemId: string; uom: string }>>({});

  // Bottom fields
  const [uploadedFile, setUploadedFile] = useState<string>('');
  const [selectedBank, setSelectedBank] = useState('');
  const [termsText, setTermsText] = useState('');
  const [notesText, setNotesText] = useState('');
  const [additionalCharges, setAdditionalCharges] = useState<AdditionalCharge[]>([
    { ledgerId: '', type: 'flat', value: 0, amount: 0 },
  ]);
  const [addLessCharges, setAddLessCharges] = useState<AddLessCharge[]>([
    {
      ledgerId: '',
      type: 'flat',
      value: 0,
      includeInAssessable: false,
      affectGstr1: true,
      amount: 0,
    },
  ]);
  const [roundOff, setRoundOff] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Global GST % Rate state (single textbox in sales, not in column)
  const [globalGstRate, setGlobalGstRate] = useState(0);
  const [includeBankDetails, setIncludeBankDetails] = useState<boolean>(false);

  const handleGlobalGstChange = (newRate: number) => {
    setGlobalGstRate(newRate);
    if (newRate === 0) {
      setIncludeBankDetails(false);
    }
    const rateDec = saleConfig.rateDecimalPlaces ?? 2;
    setLineItems((prev) =>
      prev.map((line) => {
        const priceOfQty =
          Number(line.priceOfQuantity) ||
          (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0);
        const discAmt = Number(line.discountAmount) || 0;
        const base = Math.max(0, priceOfQty - discAmt);
        const total = parseFloat((base + (base * newRate) / 100).toFixed(rateDec));
        return {
          ...line,
          gstRate: newRate,
          total,
        };
      })
    );
  };

  // Payment and Settlement States (Paid, Unpaid, Partially Paid, Modes, UPI ID, Txn ID, IST Timestamp)
  const [paymentStatus, setPaymentStatus] = useState<'Unpaid' | 'Partially Paid' | 'Paid'>('Unpaid');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'Card'>('UPI');
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [paymentDate, setPaymentDate] = useState(todayPaymentDate);
  const [recordedPayments, setRecordedPayments] = useState<SalePayment[]>([]);
  const [additionalPayments, setAdditionalPayments] = useState<SalePayment[]>([]);
  const [upiId, setUpiId] = useState<string>('');
  const [transactionId, setTransactionId] = useState<string>('');
  const [autoSyncTime, setAutoSyncTime] = useState<boolean>(true);
  const [invoiceTimestamp, setInvoiceTimestamp] = useState<string>(() => getIstTimestamp());

  // Modals & Challan
  const [showBillPreview, setShowBillPreview] = useState(false);
  const [printPaperSize, setPrintPaperSize] = useState<InvoicePaperSize>('A5');
  const [showChallanPreview, setShowChallanPreview] = useState(false);
  const [autoGenerateChallan, setAutoGenerateChallan] = useState(true);
  const [fromChallanNumber, setFromChallanNumber] = useState<string | null>(null);
  const estimateSource = useRef<string | null>(null);
  const restoredDraft = useRef<{ key: string; snapshot: string } | null>(null);
  const writtenDraft = useRef<{ key: string; snapshot: string } | null>(null);
  const [unbilledChallans, setUnbilledChallans] = useState<any[]>([]);
  const [showChallanImportModal, setShowChallanImportModal] = useState(false);
  const [challanImportSearch, setChallanImportSearch] = useState('');
  const [showAddPartyModal, setShowAddPartyModal] = useState(false);
  const [newPartyName, setNewPartyName] = useState('');
  const [newPartyPhone, setNewPartyPhone] = useState('');
  const [newPartyGstin, setNewPartyGstin] = useState('');
  const [newPartyAddress, setNewPartyAddress] = useState('');
  const [savingParty, setSavingParty] = useState(false);

  // Edit Party Modal state
  const [showEditPartyModal, setShowEditPartyModal] = useState(false);
  const [editPartyId, setEditPartyId] = useState('');
  const [editPartyName, setEditPartyName] = useState('');
  const [editPartyPhone, setEditPartyPhone] = useState('');
  const [editPartyGstin, setEditPartyGstin] = useState('');
  const [editPartyAddress, setEditPartyAddress] = useState('');
  const [savingEditParty, setSavingEditParty] = useState(false);

  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [showDraftPromptModal, setShowDraftPromptModal] = useState(false);
  const [restoredDraftTime, setRestoredDraftTime] = useState<string | null>(null);
  const [newItemName, setNewItemName] = useState('');
  const [newItemHsnCode, setNewItemHsnCode] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('');
  const [newItemPrimaryUom, setNewItemPrimaryUom] = useState('');
  const [newItemSecondaryUom, setNewItemSecondaryUom] = useState('');
  const [newItemConversionRate, setNewItemConversionRate] = useState<number>(1);
  const [newItemConversionSecQty, setNewItemConversionSecQty] = useState<number>(1);
  const [newItemPrice, setNewItemPrice] = useState<number>(0);
  const [savingItem, setSavingItem] = useState(false);

  const [showAddLedgerModal, setShowAddLedgerModal] = useState(false);
  const [newLedgerName, setNewLedgerName] = useState('');
  const [savingLedger, setSavingLedger] = useState(false);

  const [showAddBankModal, setShowAddBankModal] = useState(false);
  const [newBankName, setNewBankName] = useState('');
  const [savingBank, setSavingBank] = useState(false);

  const [showAiModal, setShowAiModal] = useState(false);
  const [aiInvoiceText, setAiInvoiceText] = useState('');
  const [aiProcessing, setAiProcessing] = useState(false);

  const [showYoutubeModal, setShowYoutubeModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');

  // Accessibility & Power-User Grid States
  const [selectedRows, setSelectedRows] = useState<number[]>([]);
  const [activeRowIndex, setActiveRowIndex] = useState<number | null>(null);
  const [undoCount, setUndoCount] = useState<number>(0);
  const [redoCount, setRedoCount] = useState<number>(0);
  const highContrastMode = useHighContrast();
  const mobileRow = useMobileItemRow(lineItems);
  const showMobileAddItem = !lineItems.some((line) => mobileRow.state(line) === 'open');
  const [tableFontSize, setTableFontSize] = useState<'sm' | 'md' | 'lg'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('billing_font_size');
      if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
    }
    return 'md';
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('billing_sound_enabled') !== 'false';
    }
    return true;
  });
  const [showShortcutsModal, setShowShortcutsModal] = useState<boolean>(false);
  const [notificationMsg, setNotificationMsg] = useState<string | null>(null);

  // WhatsApp Share State & Handler
  const [showWhatsAppModal, setShowWhatsAppModal] = useState<boolean>(false);
  const [whatsAppModalPhone, setWhatsAppModalPhone] = useState<string>('');
  const [savePhoneToContact, setSavePhoneToContact] = useState<boolean>(true);

  useEffect(() => {
    if (partyPhone) {
      const digits = partyPhone.replace(/\D/g, '');
      if (digits.length === 10) setWhatsAppModalPhone(digits);
      else if (digits.length === 12 && digits.startsWith('91')) setWhatsAppModalPhone(digits.slice(2));
      else setWhatsAppModalPhone(digits);
    }
  }, [partyPhone]);

  const handleSendWhatsAppCreate = async () => {
    const digits = whatsAppModalPhone.replace(/\D/g, '');
    let fullNumber = '';

    if (digits.length === 10) {
      fullNumber = '91' + digits;
    } else if (digits.length === 12 && digits.startsWith('91')) {
      fullNumber = digits;
    } else if (digits.length === 11 && digits.startsWith('0')) {
      fullNumber = '91' + digits.slice(1);
    }

    if (!fullNumber || fullNumber.length !== 12) {
      showNotification('Please enter a valid 10-digit WhatsApp phone number');
      return;
    }

    // Auto-persist phone permanently to contact if requested
    const pDigits = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    if (savePhoneToContact && selectedPartyId && selectedPartyId !== 'counter') {
      try {
        await fetch(`/api/ledgers/${selectedPartyId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: pDigits }),
        });
        setParties((prev) =>
          prev.map((p) => (p.id === selectedPartyId ? { ...p, phone: pDigits } : p))
        );
        setAllLedgers((prev) =>
          prev.map((p) => (p.id === selectedPartyId ? { ...p, phone: pDigits } : p))
        );
        setPartyPhone(pDigits);
      } catch (err) {
        console.warn('Failed to auto-update party phone:', err);
      }
    } else if (savePhoneToContact) {
      const customerName = parties.find((p) => p.id === selectedPartyId)?.name;
      if (customerName) {
        try {
          await fetch(`/api/ledgers/${encodeURIComponent(customerName)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: pDigits }),
          });
        } catch (err) {
          console.warn('Failed to auto-update party phone by name:', err);
        }
      }
    }

    const itemsSummary = lineItems
      .filter((l) => l.itemName)
      .map((l) => `• ${l.itemName}: ${l.quantity} ${l.uom || 'PCS'} - ₹${Number(l.total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)
      .slice(0, 8)
      .join('\n');

    const customerName = invoicePartyName;
    let msg = `*TAX INVOICE — SHRI SHARDA TRADERS*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `*Invoice No:* #${invoiceNumber}\n`;
    msg += `*Date:* ${invoiceDate}\n`;
    msg += `*Customer:* ${customerName}\n`;
    msg += `*Total Amount:* ₹${Number(grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n`;
    msg += `*Payment Status:* ${paymentStatus === 'Paid' ? 'PAID ✅' : 'UNPAID ⏳'}\n`;
    if (itemsSummary) {
      msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
      msg += `*Items:*\n${itemsSummary}\n`;
    }
    if (includeBankDetails) {
      msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
      msg += `*Bank Details for Payment (RTGS/NEFT/UPI):*\n`;
      msg += `Bank: HDFC Bank Ltd. | Branch: Nandurbar\n`;
      msg += `A/C: 50200084930219 | IFSC: HDFC0000214\n`;
      msg += `UPI: 9372722722@upi\n`;
    }
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `Thank you for your business! 🙏\n`;
    msg += `*Shri Sharda Traders, Nandurbar*\n`;
    msg += `Phone: 9372722722 / 9270702121`;

    // Try Native Share API to send the PDF file directly
    const cleanCustomer = customerName
      .replace(/[/\\:*?"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const cleanDate = invoiceDate
      .replace(/[/\\:*?"<>|]/g, '-')
      .trim();
    const invoicePdfFileName = `${invoiceNumber}-${cleanCustomer}-${cleanDate}.pdf`;

    try {
      const pdfRes = await fetch(
        `/api/sales/pdf?invoice=${invoiceNumber}&size=${printPaperSize}&bank=${includeBankDetails}`
      );
      if (pdfRes.ok) {
        const pdfBlob = await pdfRes.blob();
        const pdfFile = new File([pdfBlob], invoicePdfFileName, {
          type: 'application/pdf',
        });

        if (
          typeof navigator !== 'undefined' &&
          navigator.canShare &&
          navigator.canShare({ files: [pdfFile] })
        ) {
          await navigator.share({
            files: [pdfFile],
            title: `Tax Invoice #${invoiceNumber}`,
            text: msg,
          });
          showNotification(`Invoice PDF shared via WhatsApp!`);
          setShowWhatsAppModal(false);
          return;
        }

        // On desktop without Web Share: automatically trigger PDF download
        const dlUrl = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = invoicePdfFileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(dlUrl), 5000);
      }
    } catch (e) {
      console.warn('PDF share/download fallback:', e);
    }

    window.open(`https://wa.me/${fullNumber}?text=${encodeURIComponent(msg)}`, '_blank');
    showNotification(`PDF downloaded & opening WhatsApp for #${invoiceNumber}...`);
    setShowWhatsAppModal(false);
  };

  // Power-User & Undo/Redo Refs
  const undoStackRef = useRef<LineItem[][]>([]);
  const redoStackRef = useRef<LineItem[][]>([]);
  const lineItemsRef = useRef<LineItem[]>(lineItems);
  const selectedRowsRef = useRef<number[]>(selectedRows);
  const activeRowIndexRef = useRef<number | null>(activeRowIndex);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const isEditingSessionRef = useRef<boolean>(false);
  const notificationTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    lineItemsRef.current = lineItems;
  }, [lineItems]);

  useEffect(() => {
    selectedRowsRef.current = selectedRows;
  }, [selectedRows]);

  useEffect(() => {
    activeRowIndexRef.current = activeRowIndex;
  }, [activeRowIndex]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);


  const showNotification = (msg: string) => {
    setNotificationMsg(msg);
    if (notificationTimeoutRef.current) clearTimeout(notificationTimeoutRef.current);
    notificationTimeoutRef.current = setTimeout(() => {
      setNotificationMsg(null);
    }, 2200);
  };

  const playSound = (type: 'add' | 'delete' | 'undo' | 'redo' | 'calc' | 'duplicate') => {
    if (!soundEnabledRef.current || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.07, now);

      if (type === 'add') {
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(587, now + 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.start(now);
        osc.stop(now + 0.11);
      } else if (type === 'delete') {
        osc.frequency.setValueAtTime(370, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.11);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.start(now);
        osc.stop(now + 0.13);
      } else if (type === 'undo') {
        osc.frequency.setValueAtTime(523, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.09);
      } else if (type === 'redo') {
        osc.frequency.setValueAtTime(659, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.09);
      } else if (type === 'calc') {
        osc.frequency.setValueAtTime(659, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (type === 'duplicate') {
        osc.frequency.setValueAtTime(494, now);
        osc.frequency.exponentialRampToValueAtTime(659, now + 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.start(now);
        osc.stop(now + 0.11);
      }
    } catch {}
  };

  const recordHistory = (customItems?: LineItem[]) => {
    const snapshot = JSON.parse(JSON.stringify(customItems || lineItemsRef.current));
    undoStackRef.current.push(snapshot);
    if (undoStackRef.current.length > 50) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
  };

  const handleUndo = () => {
    if (undoStackRef.current.length === 0) return;
    const previous = undoStackRef.current.pop()!;
    redoStackRef.current.push(JSON.parse(JSON.stringify(lineItemsRef.current)));
    setLineItems(previous);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    playSound('undo');
    showNotification('Undid last action (Ctrl+Z)');
  };

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;
    const next = redoStackRef.current.pop()!;
    undoStackRef.current.push(JSON.parse(JSON.stringify(lineItemsRef.current)));
    setLineItems(next);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    playSound('redo');
    showNotification('Redid action (Ctrl+Shift+Z)');
  };

  const getDraftData = () => ({
    invoiceNumber,
    editingInvoiceId,
    editingInvoiceVersion,
    saleRequestId,
    fromChallanNumber,
    fromEstimate: estimateSource.current,
    invoiceDate,
    creditPeriod,
    poNumber,
    poDate,
    partyPhone,
    selectedPartyId,
    unlistedPartyName,
    gstin,
    billingAddress,
    shippingAddress,
    invoiceMode,
    globalLedger,
    globalDiscountType,
    globalDiscountValue,
    globalGstRate,
    saleConfig,
    lineItems,
    uploadedFile,
    selectedBank,
    termsText,
    notesText,
    additionalCharges,
    addLessCharges,
    roundOff,
    paymentStatus,
    paymentMode,
    paidAmount,
    paymentDate,
    additionalPayments,
    upiId,
    transactionId,
    autoSyncTime,
    invoiceTimestamp,
    autoGenerateChallan,
    includeBankDetails,
    savedAt: new Date().toISOString(),
  });

  const saveCurrentDraft = () => {
    try {
      const draft = getDraftData();
      const key = salesDraftKey(draft);
      const snapshot = JSON.stringify(draft);
      localStorage.setItem(key, snapshot);
      writtenDraft.current = { key, snapshot };
      return writtenDraft.current;
    } catch (e) {
      console.error('Failed to save draft', e);
      return null;
    }
  };

  const clearCurrentDraft = () => {
    try {
      for (const entry of [restoredDraft.current, writtenDraft.current]) {
        if (entry) removeSalesDraft(localStorage, entry.key, entry.snapshot);
      }
    } catch (error) {
      console.error('Could not clear the sale draft', error);
    }
    restoredDraft.current = null;
    writtenDraft.current = null;
    setRestoredDraftTime(null);
  };

  const itemCreateUrl = (resume: boolean) => {
    const params = new URLSearchParams();
    if (editingInvoiceId) params.set('edit', editingInvoiceId);
    else if (fromChallanNumber) params.set('fromChallan', fromChallanNumber);
    else if (estimateSource.current) params.set('fromEstimate', estimateSource.current);
    if (!resume) params.set('skipDraft', '1');
    const returnUrl = `/company/sales/create${params.size ? `?${params}` : ''}`;
    return `/company/item-master/create?returnUrl=${encodeURIComponent(returnUrl)}`;
  };

  const handleSaveDraftAndRedirect = () => {
    if (!saveCurrentDraft()) {
      showNotification('Could not save the draft on this device.');
      return;
    }
    setShowDraftPromptModal(false);
    router.push(itemCreateUrl(true));
  };

  const handleProceedWithoutDraft = () => {
    setShowDraftPromptModal(false);
    router.push(itemCreateUrl(false));
  };

  // AUTO SYNC TIME: Live ticks every second in Indian Standard Time (IST)
  useEffect(() => {
    if (!autoSyncTime) return;
    setInvoiceTimestamp(getIstTimestamp());
    const timer = setInterval(() => {
      setInvoiceTimestamp(getIstTimestamp());
    }, 1000);
    return () => clearInterval(timer);
  }, [autoSyncTime]);

  const restoreDraft = (d: ReturnType<typeof getDraftData>) => {
    if (typeof d.saleRequestId === 'string' && /^sale-[a-zA-Z0-9-]{8,100}$/.test(d.saleRequestId)) setSaleRequestId(d.saleRequestId);
    if (d.invoiceDate && !d.fromChallanNumber) setInvoiceDate(d.invoiceDate);
    if (d.creditPeriod !== undefined) setCreditPeriod(d.creditPeriod);
    if (d.poNumber !== undefined) setPoNumber(d.poNumber);
    if (d.poDate !== undefined) setPoDate(d.poDate);
    if (d.partyPhone !== undefined) setPartyPhone(d.partyPhone);
    if (d.selectedPartyId !== undefined && (!d.fromChallanNumber || d.selectedPartyId || d.unlistedPartyName !== undefined)) {
      setSelectedPartyId(d.selectedPartyId);
    }
    if (d.unlistedPartyName !== undefined) setUnlistedPartyName(d.unlistedPartyName);
    if (d.gstin !== undefined) setGstin(d.gstin);
    if (d.billingAddress !== undefined) setBillingAddress(d.billingAddress);
    if (d.shippingAddress !== undefined) setShippingAddress(d.shippingAddress);
    if (d.invoiceMode) setInvoiceMode(d.invoiceMode);
    if (d.globalLedger) setGlobalLedger(d.globalLedger);
    if (d.globalDiscountType) setGlobalDiscountType(d.globalDiscountType);
    if (d.globalDiscountValue) setGlobalDiscountValue(d.globalDiscountValue);
    if (typeof d.globalGstRate === 'number') setGlobalGstRate(d.globalGstRate);
    if (d.saleConfig) setSaleConfig(d.saleConfig);
    if (Array.isArray(d.lineItems) && d.lineItems.length > 0) setLineItems(d.lineItems.map((line: LineItem) => reconcileCountUnitQuantity(line)));
    if (d.uploadedFile) setUploadedFile(d.uploadedFile);
    if (d.selectedBank) setSelectedBank(d.selectedBank);
    if (d.termsText !== undefined) setTermsText(d.termsText);
    if (d.notesText !== undefined) setNotesText(d.notesText);
    if (d.additionalCharges) setAdditionalCharges(d.additionalCharges);
    if (d.addLessCharges) setAddLessCharges(d.addLessCharges);
    if (d.roundOff !== undefined) setRoundOff(d.roundOff);
    if (d.paymentStatus) setPaymentStatus(d.paymentStatus);
    if (d.paymentMode) setPaymentMode(d.paymentMode);
    if (d.paidAmount !== undefined) setPaidAmount(d.paidAmount);
    if (d.paymentDate) setPaymentDate(d.paymentDate);
    if (Array.isArray(d.additionalPayments)) setAdditionalPayments(d.additionalPayments);
    if (d.upiId !== undefined) setUpiId(d.upiId);
    if (d.transactionId !== undefined) setTransactionId(d.transactionId);
    if (d.autoSyncTime !== undefined) setAutoSyncTime(d.autoSyncTime);
    if (d.invoiceTimestamp) setInvoiceTimestamp(d.invoiceTimestamp);
    if (d.autoGenerateChallan !== undefined) setAutoGenerateChallan(d.autoGenerateChallan);
    if (d.includeBankDetails !== undefined) setIncludeBankDetails(d.includeBankDetails);
    if (d.savedAt) {
      const timeStr = new Date(d.savedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      setRestoredDraftTime(timeStr);
    } else {
      setRestoredDraftTime('Recently');
    }
  };

  const restoreDecimalSettings = () => {
    try {
      const savedDec = localStorage.getItem('sale_decimal_config');
      if (savedDec) {
        const dec = JSON.parse(savedDec);
        setSaleConfig((prev) => ({
          ...prev,
          qtyDecimalPlaces: dec.qtyDecimalPlaces ?? prev.qtyDecimalPlaces ?? 2,
          rateDecimalPlaces: dec.rateDecimalPlaces ?? prev.rateDecimalPlaces ?? 2,
        }));
      }
    } catch (e) {
      console.error('Error restoring decimal settings', e);
    }
  };

  const loadInvoiceParty = (name: string, pool: LedgerOption[]) => {
    const key = partyNameKey(name);
    const matched = pool.find((party) => partyNameKey(party.name) === key);
    const counter = key === partyNameKey('Counter Sales');
    setSelectedPartyId(matched?.id || (counter ? 'counter' : ''));
    setUnlistedPartyName(!matched && !counter ? name || '' : '');
    setPartyPhone(matched?.phone || '');
    setGstin(matched?.gstin || '');
    setBillingAddress(matched?.address || (counter ? 'Counter / Walk-in' : ''));
    setShippingAddress('');
  };

  const importChallanIntoInvoice = (
    challan: any,
    itemsPool: ItemOption[] = items,
    partiesPool: LedgerOption[] = parties
  ) => {
    if (!challan) return;
    estimateSource.current = null;
    setFromChallanNumber(challan.challanNumber);
    setInvoiceNumber(challan.challanNumber);
    if (challan.challanDate) setInvoiceDate(challan.challanDate);
    setEditingInvoiceId(null);
    setEditingInvoiceVersion(null);
    setSaleRequestId(newSaleRequestId());

    loadInvoiceParty(challan.partyName, partiesPool);

    // Parse itemsJson
    let parsed: any = null;
    if (challan.itemsJson) {
      try {
        parsed = typeof challan.itemsJson === 'string' ? JSON.parse(challan.itemsJson) : challan.itemsJson;
      } catch (e) {
        console.error('Error parsing challan itemsJson:', e);
      }
    }

    if (parsed?.billingAddress) {
      setBillingAddress(parsed.billingAddress);
    }
    if (parsed?.shippingAddress) {
      setShippingAddress(parsed.shippingAddress);
    }

    const chItems = parsed?.items && Array.isArray(parsed.items) ? parsed.items : [];
    if (chItems.length > 0) {
      const rateDec = saleConfig.rateDecimalPlaces ?? 2;
      const qtyDec = saleConfig.qtyDecimalPlaces ?? 2;

      const mappedLines: LineItem[] = chItems.map((ci: any, idx: number) => {
        const matched = ci.oneOff ? undefined : itemsPool.find((item) => item.id === ci.itemId) ??
          itemsPool.find((item) => item.name.toLowerCase() === (ci.itemName || '').toLowerCase());

        const dispatchQty = Number(ci.quantity) || 1;
        const recordedPrimary = getShortUom(ci.primaryUom || matched?.primaryUom?.uqc || matched?.primaryUom?.name || ci.uom);
        const recordedFixedFactor = ci.quantityUnit === 'secondary' ? getFixedUnitFactor(recordedPrimary, ci.uom) : undefined;
        const configuredSecondary = recordedFixedFactor !== undefined ? getShortUom(ci.uom) : matched ? getConfiguredItemUnits(matched).secondaryUom : getShortUom(ci.secondaryUom);
        const savedFactor = getFixedUnitFactor(recordedPrimary, configuredSecondary) ?? Number(ci.secondaryPerPrimary);
        const usesSecondaryQty = ci.quantityUnit === 'secondary' && getShortUom(ci.uom) === configuredSecondary && Number.isFinite(savedFactor) && savedFactor > 0;
        const qty = usesSecondaryQty ? dispatchQty / savedFactor : dispatchQty;
        const primaryShort = getShortUom(
          (usesSecondaryQty && ci.primaryUom) || matched?.primaryUom?.uqc || matched?.primaryUom?.name || ci.uom
        ) || 'PCS';
        const isDoor =
          matched?.group?.name?.toLowerCase().includes('door') ||
          (ci.itemName && ci.itemName.toLowerCase().includes('door'));
        const skipDimensions = skipsChallanDimensions(ci.itemName) || skipsChallanDimensions(matched?.name);
        const hasDims = configuredSecondary === 'SQF' && !skipDimensions && Boolean(
          ci.hasDimensions !== false &&
          ci.length &&
          ci.width &&
          Number(ci.length) > 0 &&
          Number(ci.width) > 0
        );

        const dimUnit: 'ft' | 'inch' = ci.dimUnit || (isDoor ? 'inch' : 'ft');
        const length = hasDims ? Number(ci.length) : 0;
        const width = hasDims ? Number(ci.width) : 0;
        const secShort = configuredSecondary;

        let factorPerUnit = 0;
        if (usesSecondaryQty) {
          factorPerUnit = savedFactor;
        } else if (hasDims) {
          if (dimUnit === 'inch') {
            factorPerUnit = parseFloat(((length * width) / 144).toFixed(qtyDec));
          } else {
            factorPerUnit = parseFloat((length * width).toFixed(qtyDec));
          }
        } else if (secShort) {
          factorPerUnit = getSecondaryPerPrimary(primaryShort, secShort, matched?.conversionRate, matched?.conversionSecondaryQty);
        }

        const totalSecQty = usesSecondaryQty
          ? dispatchQty
          : secShort ? parseFloat((qty * factorPerUnit).toFixed(qtyDec)) : 0;

        // Determine price / rate
        const primaryPrice = Number(matched?.primaryUomPrice) || 0;
        const rawPrice = primaryPrice || Number(matched?.mrp) || 0;
        const storedSecPrice = usesSecondaryQty && getShortUom(matched?.secondaryUom) !== secShort
          ? 0
          : Number(matched?.secondaryUomPrice) || 0;
        let ratePerSec = 0;
        let unitPrice = 0;

        if (secShort && storedSecPrice > 0) {
          ratePerSec = storedSecPrice;
          unitPrice = usesSecondaryQty ? factorPerUnit * ratePerSec : parseFloat((factorPerUnit * ratePerSec).toFixed(rateDec));
        } else if (!primaryPrice && (hasDims || usesSecondaryQty) && secShort === 'SQF' && factorPerUnit > 1 && rawPrice > 0 && rawPrice <= 350) {
          ratePerSec = rawPrice;
          unitPrice = usesSecondaryQty ? factorPerUnit * ratePerSec : parseFloat((factorPerUnit * ratePerSec).toFixed(rateDec));
        } else {
          unitPrice = rawPrice;
          ratePerSec = factorPerUnit > 0 ? parseFloat((unitPrice / factorPerUnit).toFixed(rateDec)) : 0;
        }

        const gst = globalGstRate;
        const priceOfQuantity = getConvertedLineAmount(qty, unitPrice, primaryShort, secShort, ratePerSec, rateDec);
        const discAmt = 0;
        const base = Math.max(0, priceOfQuantity - discAmt);
        const total = parseFloat((base + (base * gst) / 100).toFixed(rateDec));

        const note = hasDims
          ? ci.conversionNote ||
            (isDoor
              ? `1 ${primaryShort} (${length}″×${width}″ ÷ 144) = ${factorPerUnit} ${secShort}`
              : `1 ${primaryShort} (${length}′×${width}′) = ${factorPerUnit} ${secShort}`)
          : '';

        return {
          id: String(Date.now() + idx),
          itemId: ci.oneOff ? '' : matched?.id || ci.itemId || '',
          itemName: matched?.name || ci.itemName || '',
          hsnCode: matched?.hsnCode || ci.hsnCode || getDefaultHsnCode(ci.itemName),
          ledgerId: matched?.incomeLedger || globalLedger || 'Sale',
          ledgerName: matched?.incomeLedger || globalLedger || 'Sale',
          uom: primaryShort,
          secondaryUom: secShort,
          quantityUom: undefined,
          dimUnit,
          length,
          width,
          sqftPerUnit: factorPerUnit,
          quantity: qty,
          totalSqft: totalSecQty,
          ratePerSqft: ratePerSec,
          unitPrice,
          priceOfQuantity,
          discountType: 'percentage',
          discountValue: 0,
          discountAmount: 0,
          gstRate: gst,
          total,
          conversionNote: note,
        };
      });

      setLineItems(mappedLines);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function loadData() {
      const searchParams = new URLSearchParams(window.location.search);
      const editParam = searchParams.get('edit') || searchParams.get('id');
      const fromChallanParam = editParam ? null : searchParams.get('fromChallan');
      const fromEstimateParam = editParam || fromChallanParam ? null : searchParams.get('fromEstimate');
      estimateSource.current = fromEstimateParam;
      try {
        const [ledgersRes, itemsRes, salesRes, dcRes, numberRes] = await Promise.all([
          fetch('/api/ledgers', { signal }),
          fetch('/api/items', { signal }),
          fetch('/api/sales', { signal }),
          fetch('/api/delivery-challans?billingStatus=Unbilled', { signal }),
          fetch('/api/document-number', { signal }),
        ]);

        const ledgersData = await ledgersRes.json();
        const itemsData = await itemsRes.json();
        const salesData = await salesRes.json();
        if (!salesRes.ok || !Array.isArray(salesData)) throw new Error('Could not load sales. Reload the page to try again.');
        const targetSale = editParam ? salesData.find((sale) => sale.invoiceNumber === editParam || sale.id === editParam) : null;
        let savedDraft: ReturnType<typeof readSalesDraft<ReturnType<typeof getDraftData>>> = null;
        if (!searchParams.has('skipDraft')) {
          try {
            savedDraft = readSalesDraft(localStorage, {
              editingInvoiceId: targetSale?.id,
              fromChallanNumber: fromChallanParam,
              fromEstimate: fromEstimateParam,
            }, salesData);
          } catch {
            // Browser storage can be disabled even when the sales API is available.
          }
        }
        let unbilledData: any[] = [];
        if (dcRes.ok) {
          unbilledData = await dcRes.json();
          if (Array.isArray(unbilledData)) {
            setUnbilledChallans(unbilledData);
          }
        }

        if (Array.isArray(ledgersData)) {
          setAllLedgers(ledgersData);
          setParties(ledgersData);
          const banks = ledgersData.filter(
            (l: any) => l.group?.name === 'Bank' || l.group?.name === 'Cash'
          );
          setBankLedgers(banks);
        }

        if (Array.isArray(itemsData)) {
          setItems(itemsData);
        }

        if (Array.isArray(salesData)) {
          setSalesList(salesData);

          if (editParam) {
            if (!targetSale) {
              setInvoiceLoadError('Invoice not found. Open it again from Sales.');
              return;
            }
            setInvoiceNumber(targetSale.invoiceNumber);
            setEditingInvoiceId(targetSale.id);
            setEditingInvoiceVersion(targetSale.updatedAt);
            setInvoiceDate(targetSale.invoiceDate);
            setGlobalGstRate(getSavedGstRate(targetSale));
            setAutoSyncTime(false);
            const payments = getSalePayments(targetSale);
            setRecordedPayments(targetSale.paymentsJson ? payments : []);
            setAdditionalPayments([]);
            setPaymentDate(payments[0]?.date || todayPaymentDate());
            if (targetSale.paymentStatus) setPaymentStatus(targetSale.paymentStatus === 'Partial' ? 'Partially Paid' : targetSale.paymentStatus);
            if (targetSale.paymentMode) setPaymentMode(targetSale.paymentMode);
            if (targetSale.paidAmount) setPaidAmount(targetSale.paidAmount);
            if (targetSale.upiId) setUpiId(targetSale.upiId);
            if (targetSale.transactionId) setTransactionId(targetSale.transactionId);
            if (targetSale.invoiceTime) setInvoiceTimestamp(targetSale.invoiceTime);

            loadInvoiceParty(targetSale.partyName, Array.isArray(ledgersData) ? ledgersData : []);

            // Parse itemsJson
            if (targetSale.itemsJson) {
              try {
                const parsed = JSON.parse(targetSale.itemsJson);
                if (Array.isArray(parsed.items) && parsed.items.length > 0) {
                  setLineItems(parsed.items.map((line: LineItem) => reconcileCountUnitQuantity(line)));
                }
                if (parsed.billingAddress) setBillingAddress(parsed.billingAddress);
                if (parsed.shippingAddress) setShippingAddress(parsed.shippingAddress);
                if (parsed.additionalCharges) setAdditionalCharges(parsed.additionalCharges);
                if (parsed.addLessCharges) setAddLessCharges(parsed.addLessCharges);
                if (parsed.bank) setSelectedBank(parsed.bank);
                if (parsed.termsText) setTermsText(parsed.termsText);
                if (parsed.notesText) setNotesText(parsed.notesText);
                if (parsed.includeBankDetails !== undefined) setIncludeBankDetails(parsed.includeBankDetails);
              } catch (e) {
                console.error('Error parsing sale itemsJson for editing:', e);
              }
            }
          } else {
            if (!numberRes.ok) throw new Error('Could not load the next document number.');
            const numbering = await numberRes.json();
            setInvoiceNumber(numbering.nextNumber);
            setEditingInvoiceId(null);
            setEditingInvoiceVersion(null);
            // Keep the restored draft's request ID so refreshing after a lost save response cannot duplicate a bill.
          }
        }

        if (fromChallanParam) {
          try {
            let targetChallan = Array.isArray(unbilledData)
              ? unbilledData.find((c: any) => c.challanNumber === fromChallanParam)
              : null;
            if (!targetChallan) {
              const singleRes = await fetch(`/api/delivery-challans?challanNumber=${encodeURIComponent(fromChallanParam)}`, { signal });
              if (singleRes.ok) {
                const singleData = await singleRes.json();
                if (Array.isArray(singleData) && singleData.length > 0) {
                  targetChallan = singleData[0];
                }
              }
            }
            if (signal.aborted) return;
            if (targetChallan?.billingStatus === 'Billed') {
              router.replace(`/company/sales/create?edit=${encodeURIComponent(targetChallan.invoiceNumber || fromChallanParam)}`);
              return;
            }
            if (targetChallan) {
              importChallanIntoInvoice(
                targetChallan,
                Array.isArray(itemsData) ? itemsData : [],
                Array.isArray(ledgersData) ? ledgersData : []
              );
            } else throw new Error('The delivery challan could not be loaded.');
          } catch (dcErr) {
            if (signal.aborted) return;
            console.error('Failed to auto-import delivery challan:', dcErr);
            setInvoiceLoadError('The delivery challan could not be loaded. Reopen it from Delivery Challans.');
            return;
          }
        }

        if (fromEstimateParam && !savedDraft) {
          try {
            let quoteData: any = null;
            let pending = null;
            try {
              const stored = sessionStorage.getItem('convert_estimate_to_sale');
              pending = stored ? JSON.parse(stored) : null;
            } catch {
              // A saved estimate can also be loaded directly by its document number.
            }
            if (pending && (fromEstimateParam === 'true' || (pending.fromEstimateDocNo || pending.estimateNumber) === fromEstimateParam)) {
              quoteData = pending;
            } else if (fromEstimateParam !== 'true') {
              const qRes = await fetch(`/api/estimates?docNo=${encodeURIComponent(fromEstimateParam)}`, { signal });
              if (qRes.ok) {
                const fetched = await qRes.json();
                if (Array.isArray(fetched) && fetched.length > 0) {
                  quoteData = fetched[0];
                } else if (fetched?.documentNumber) {
                  quoteData = fetched;
                }
              }
            }

            if (quoteData) {
              if (quoteData.documentDate) setInvoiceDate(quoteData.documentDate);
              loadInvoiceParty(quoteData.partyName, Array.isArray(ledgersData) ? ledgersData : []);
              if (quoteData.billingAddress) setBillingAddress(quoteData.billingAddress);
              if (quoteData.shippingAddress) setShippingAddress(quoteData.shippingAddress);
              if (quoteData.termsConditions) setTermsText(quoteData.termsConditions);

              // Parse line items
              let itemsList: any[] = [];
              if (Array.isArray(quoteData.lineItems)) {
                itemsList = quoteData.lineItems;
              } else if (quoteData.itemsJson) {
                try {
                  const parsed = JSON.parse(quoteData.itemsJson);
                  if (Array.isArray(parsed.items)) itemsList = parsed.items;
                  else if (Array.isArray(parsed)) itemsList = parsed;
                  if (parsed.billingAddress && !quoteData.billingAddress) setBillingAddress(parsed.billingAddress);
                  if (parsed.shippingAddress && !quoteData.shippingAddress) setShippingAddress(parsed.shippingAddress);
                  if (parsed.termsConditions && !quoteData.termsConditions) setTermsText(parsed.termsConditions);
                } catch (e) {
                  console.error('Error parsing quote itemsJson:', e);
                }
              }

              if (itemsList.length > 0) {
                const mapped = itemsList.map((it: any, idx: number) => {
                  const matchedItem = Array.isArray(itemsData)
                    ? itemsData.find((m: any) => m.name === it.itemName || m.id === it.itemId)
                    : null;
                  return {
                    id: String(Date.now() + idx),
                    itemId: matchedItem?.id || it.itemId || '',
                    itemName: matchedItem?.name || it.itemName || '',
                    hsnCode: it.hsnCode || matchedItem?.hsnCode || getDefaultHsnCode(it.itemName),
                    ledgerId: matchedItem?.incomeLedger || globalLedger || 'Sale',
                    ledgerName: matchedItem?.incomeLedger || globalLedger || 'Sale',
                    uom: it.uom || matchedItem?.primaryUnit || 'PCS',
                    secondaryUom: matchedItem ? getConfiguredItemUnits(matchedItem).secondaryUom : getShortUom(it.secondaryUom),
                    dimUnit: it.dimUnit || 'ft',
                    length: Number(it.length) || 0,
                    width: Number(it.width) || 0,
                    sqftPerUnit: Number(it.sqftPerUnit) || 0,
                    quantity: Number(it.quantity) || 1,
                    totalSqft: Number(it.totalSqft) || 0,
                    ratePerSqft: Number(it.ratePerSqft) || 0,
                    unitPrice: Number(it.unitPrice) || 0,
                    priceOfQuantity: Number(it.priceOfQuantity) || 0,
                    discountType: it.discountType || 'percentage',
                    discountValue: Number(it.discountValue) || 0,
                    discountAmount: Number(it.discountAmount) || 0,
                    gstRate: Number(it.gstRate) || 0,
                    total: Number(it.total) || 0,
                    conversionNote: it.conversionNote || '',
                  };
                });
                setLineItems(mapped.map((line: LineItem) => reconcileCountUnitQuantity(line)));
              }
            } else throw new Error('The estimate could not be loaded.');
          } catch (estErr) {
            if (signal.aborted) return;
            console.error('Failed to auto-import estimate:', estErr);
            setInvoiceLoadError('The estimate could not be loaded. Reopen it from Estimate/Quotation.');
            return;
          }
        }

        if (signal.aborted) return;
        if (savedDraft) {
          restoredDraft.current = savedDraft;
          restoreDraft(savedDraft.draft);
          if (!editParam && Array.isArray(itemsData)) {
            const decimals = savedDraft.draft.saleConfig || saleConfig;
            setLineItems(previous => previous.map(line => reconcileCountUnitDraftLine(reconcilePrimaryOnlyDraftLine(line, itemsData.find((item: ItemOption) => item.id === line.itemId)), decimals.qtyDecimalPlaces ?? 2, decimals.rateDecimalPlaces ?? 2)));
          }
        }
        restoreDecimalSettings();
        if (searchParams.has('skipDraft')) {
          const url = new URL(window.location.href);
          url.searchParams.delete('skipDraft');
          window.history.replaceState({}, '', url);
        }
      } catch (err) {
        if (signal.aborted) return;
        console.error(err);
        setInvoiceLoadError('Could not load the invoice. Reload the page to try again.');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    loadData();
    return () => controller.abort();
  }, []);

  const handleOpenBillPreview = () => {
    if (autoSyncTime) {
      setInvoiceTimestamp(getIstTimestamp());
    }
    setShowBillPreview(true);
  };

  const handleOpenChallanPreview = () => {
    if (autoSyncTime) {
      setInvoiceTimestamp(getIstTimestamp());
    }
    setShowChallanPreview(true);
  };



  const handleSelectParty = (partyId: string) => {
    setSelectedPartyId(partyId);
    setUnlistedPartyName('');
    const found = parties.find((p) => p.id === partyId);
    if (found) {
      setGstin(found.gstin || '');
      setPartyPhone(found.phone || '');
      setBillingAddress(found.address || found.name + (found.gstin ? `\nGSTIN: ${found.gstin}` : ''));
    } else if (partyId === 'counter') {
      setGstin('');
      setPartyPhone('');
      setBillingAddress('Counter Sales (Cash / Walk-in)');
    } else {
      setGstin('');
      setPartyPhone('');
      setBillingAddress('');
    }
  };

  const handleOpenEditParty = () => {
    if (!selectedPartyId || selectedPartyId === 'counter') {
      showNotification('Please select a party/customer to edit');
      return;
    }
    const found = parties.find((p) => p.id === selectedPartyId);
    if (found) {
      setEditPartyId(found.id);
      setEditPartyName(found.name || '');
      setEditPartyPhone(found.phone || partyPhone || '');
      setEditPartyGstin(found.gstin || gstin || '');
      setEditPartyAddress(found.address || billingAddress || '');
      setShowEditPartyModal(true);
    }
  };

  const handleUpdateParty = async () => {
    if (!editPartyId || !editPartyName.trim()) return;
    try {
      setSavingEditParty(true);
      const res = await fetch(`/api/ledgers/${editPartyId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editPartyName.trim(),
          phone: editPartyPhone.trim() || null,
          gstin: editPartyGstin.trim() || null,
          address: editPartyAddress.trim() || null,
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        setParties((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
        setAllLedgers((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
        setPartyPhone(updated.phone || '');
        setGstin(updated.gstin || '');
        setBillingAddress(updated.address || updated.name);
        setShowEditPartyModal(false);
        showNotification('Party details updated permanently!');
      } else {
        const err = await res.json();
        showNotification(err.error || 'Failed to update party');
      }
    } catch (err: any) {
      console.error(err);
      showNotification('Error updating party');
    } finally {
      setSavingEditParty(false);
    }
  };

  // Select Item on a row:
  // ONLY activate Sq.Ft / Secondary Unit conversion when item.secondaryUom is given!
  // Otherwise, show Primary Unit only (shortform, mostly PCS) and keep Secondary Unit columns empty.
  const handleItemSelect = (index: number, itemId: string) => {
    recordHistory();
    const item = items.find((i) => i.id === itemId);
    const updated = [...lineItems];

    if (item) {
      playSound('add');
      const unitDefaults = getSalesItemUnitDefaults(item, saleConfig.qtyDecimalPlaces ?? 2, saleConfig.rateDecimalPlaces ?? 2);
      const primaryShort = unitDefaults.primaryUom;
      const secShort = unitDefaults.secondaryUom;
      const isChannel = unitDefaults.dimensionKind === 'length-inch';
      const isDoor = unitDefaults.dimensionKind === 'area-inch';

      const primaryPrice = Number(item.primaryUomPrice) || 0;
      const rawPrice = primaryPrice || Number(item.mrp) || 0;
      const gst = globalGstRate !== undefined ? globalGstRate : (item.isGstApplicable ? Number(item.gstRate || 0) : 0);
      updated[index] ??= createEmptyLineItem(globalLedger || 'Sale');
      const qty = updated[index].quantity > 0 ? updated[index].quantity : 1;

      if (secShort) {
        // Conversion is enabled only by the saved secondary unit.
        const { dimUnit, length: defaultLen, width: defaultWid, sqftPerUnit: factorPerUnit,
          ratePerSqft: ratePerSec, unitPrice } = unitDefaults;
        const qtyDec = saleConfig.qtyDecimalPlaces ?? 2;
        const rateDec = saleConfig.rateDecimalPlaces ?? 2;

        const totalSecQty = parseFloat((qty * factorPerUnit).toFixed(qtyDec));
        const priceOfQuantity = getConvertedLineAmount(qty, unitPrice, primaryShort, secShort, ratePerSec, rateDec);
        const discAmt =
          updated[index].discountType === 'percentage'
            ? parseFloat(((priceOfQuantity * updated[index].discountValue) / 100).toFixed(rateDec))
            : updated[index].discountValue;
        const base = Math.max(0, priceOfQuantity - discAmt);
        const total = parseFloat((base + (base * gst) / 100).toFixed(rateDec));

        const note = isChannel
          ? `1 ${primaryShort} (${defaultLen}″) = ${factorPerUnit} ${secShort}`
          : isDoor
          ? `1 ${primaryShort} (${defaultLen}″×${defaultWid}″ ÷ 144) = ${factorPerUnit.toFixed(qtyDec)} ${secShort}`
          : getUnitConversionLabel(primaryShort, secShort, factorPerUnit, qtyDec);

        const itemHsn = item.hsnCode || getDefaultHsnCode(item.name);

        updated[index] = {
          ...updated[index],
          itemId: item.id,
          itemName: item.name,
          hsnCode: itemHsn,
          ledgerId: item.incomeLedger || globalLedger || 'Sale',
          ledgerName: item.incomeLedger || globalLedger || 'Sale',
          uom: primaryShort,
          secondaryUom: secShort,
          dimUnit,
          length: defaultLen,
          quantityUom: undefined,
          width: defaultWid,
          sqftPerUnit: factorPerUnit,
          quantity: qty,
          totalSqft: totalSecQty,
          ratePerSqft: ratePerSec,
          unitPrice,
          priceOfQuantity,
          gstRate: gst,
          discountAmount: discAmt,
          total,
          conversionNote: note,
        };
      } else {
        // NO Secondary Unit -> Primary Unit only, keep Secondary Unit columns empty!
        const unitPrice = rawPrice;

        const priceOfQuantity = Math.round(qty * unitPrice * 100) / 100;
        const discAmt =
          updated[index].discountType === 'percentage'
            ? Math.round(((priceOfQuantity * updated[index].discountValue) / 100) * 100) / 100
            : updated[index].discountValue;
        const base = Math.max(0, priceOfQuantity - discAmt);
        const total = Math.round((base + (base * gst) / 100) * 100) / 100;

        const itemHsn = item.hsnCode || getDefaultHsnCode(item.name);

        updated[index] = {
          ...updated[index],
          itemId: item.id,
          itemName: item.name,
          hsnCode: itemHsn,
          ledgerId: item.incomeLedger || globalLedger || 'Sale',
          ledgerName: item.incomeLedger || globalLedger || 'Sale',
          uom: primaryShort,
          secondaryUom: '',
          quantityUom: undefined,
          dimUnit: 'ft',
          length: 0,
          width: 0,
          sqftPerUnit: 0,
          quantity: qty,
          totalSqft: 0,
          ratePerSqft: 0,
          unitPrice,
          priceOfQuantity,
          gstRate: gst,
          discountAmount: discAmt,
          total,
          conversionNote: undefined,
        };
      }

      // Auto-add next row: when an item is selected, if this is the last row or all subsequent rows are filled, append a new empty row
      const isLastRow = index === updated.length - 1;
      const hasTrailingEmpty = updated.slice(index + 1).some((r) => !r.itemId);
      if (isLastRow || !hasTrailingEmpty) {
        updated.push(
          createEmptyLineItem(
            globalLedger || 'Sale',
            globalDiscountType || 'flat',
            parseFloat(globalDiscountValue) || 0,
            globalGstRate !== undefined ? globalGstRate : 0
          )
        );
      }
    } else {
      updated[index] = createEmptyLineItem(
        globalLedger || 'Sale',
        updated[index]?.discountType || globalDiscountType || 'flat',
        updated[index]?.discountValue || 0,
        globalGstRate !== undefined ? globalGstRate : 0
      );
    }
    setLineItems(updated);
  };

  const updateLineField = (index: number, field: keyof LineItem, value: any) => {
    const updated = [...lineItems];
    const previous = updated[index];
    const primaryValue = field === 'quantity' ? salesQuantityToPrimary(previous, value) : value;
    if (field === 'quantity' && getSalesQuantityOptions(previous).length > 0) {
      setQuantityInputs(inputs => ({ ...inputs, [previous.id]: { text: String(value), quantity: primaryValue, itemId: previous.itemId, uom: getSalesQuantityDisplay(previous).uom } }));
    }
    const item = { ...previous, [field]: primaryValue };
    if (field === 'ratePerSqft' && getSalesUnitPriceField(previous) === 'ratePerSqft') {
      item.secondaryUom = 'DOZ';
      item.sqftPerUnit = 1 / 12;
    }
    const qty = Number(item.quantity) || 0;
    const hasSec = Boolean(item.secondaryUom);
    const qtyDec = saleConfig.qtyDecimalPlaces ?? 2;
    const rateDec = saleConfig.rateDecimalPlaces ?? 2;

    if (hasSec) {
      const isChannelItem =
        item.secondaryUom === 'IN';
      const isDoorItem =
        !isChannelItem && (item.dimUnit === 'inch' || (item.itemName || '').toLowerCase().includes('door'));

      // Secondary unit conversion active
      if (isChannelItem && (field === 'length' || field === 'dimUnit')) {
        const length = Number(item.length) > 0 ? Number(item.length) : 1;
        item.width = 0;
        item.dimUnit = 'inch';
        item.sqftPerUnit = length;
        item.conversionNote = `1 ${item.uom} (${length}″) = ${length} ${item.secondaryUom}`;
      } else if (
        item.secondaryUom === 'SQF' &&
        (field === 'length' || field === 'width' || field === 'dimUnit')
      ) {
        const length = Number(item.length) > 0 ? Number(item.length) : 1;
        const width = Number(item.width) > 0 ? Number(item.width) : 1;

        if (isDoorItem) {
          // DOORS: square inches / 144
          item.sqftPerUnit = parseFloat(((length * width) / 144).toFixed(qtyDec));
          item.conversionNote = `1 ${item.uom} (${length}″×${width}″ ÷ 144) = ${item.sqftPerUnit.toFixed(qtyDec)} ${item.secondaryUom}`;
        } else {
          // PLYWOOD / SHEETS: feet
          item.sqftPerUnit = parseFloat((length * width).toFixed(qtyDec));
          item.conversionNote = `1 ${item.uom} = ${item.sqftPerUnit.toFixed(qtyDec)} ${item.secondaryUom}`;
        }
      } else if (field === 'sqftPerUnit') {
        item.sqftPerUnit = Number(value) > 0 ? Number(value) : 1;
        item.conversionNote = isChannelItem
          ? `1 ${item.uom} (${item.sqftPerUnit}″) = ${item.sqftPerUnit} ${item.secondaryUom}`
          : `1 ${item.uom} = ${item.sqftPerUnit.toFixed(qtyDec)} ${item.secondaryUom}`;
      }

      const fixedFactor = getFixedUnitFactor(item.uom, item.secondaryUom);
      const factor = fixedFactor ?? (Number(item.sqftPerUnit) > 0 ? Number(item.sqftPerUnit) : 1);
      item.sqftPerUnit = factor;
      if (fixedFactor !== undefined) item.conversionNote = getUnitConversionLabel(item.uom, item.secondaryUom, factor);
      item.totalSqft = parseFloat((qty * factor).toFixed(qtyDec));

      if (
        field === 'ratePerSqft' ||
        field === 'length' ||
        field === 'width' ||
        field === 'sqftPerUnit' ||
        field === 'dimUnit'
      ) {
        // Formula: Changing Rate per Secondary Unit (or L / L x W) updates Primary Unit Price & Price of Quantity
        const rateSec = Number(item.ratePerSqft) || 0;
        item.unitPrice = parseFloat((factor * rateSec).toFixed(rateDec));
      } else if (field === 'unitPrice') {
        // Inverse Formula: Changing Primary Unit Price updates Rate per Secondary Unit
        const uPrice = Number(item.unitPrice) || 0;
        item.ratePerSqft = factor > 0 ? parseFloat((uPrice / factor).toFixed(rateDec)) : uPrice;
      }
    } else {
      // No Secondary Unit -> Direct Primary Unit calculation only
      item.sqftPerUnit = 0;
      item.totalSqft = 0;
      item.ratePerSqft = 0;

      const isScrewItem = (item.itemName || '').toLowerCase().includes('screw');
      if (isScrewItem && qty > 0) {
        const boxes = Math.floor(qty / 200);
        const remPcs = qty % 200;
        const doz = Math.floor(remPcs / 12);
        const loose = remPcs % 12;

        let breakdown = '';
        if (boxes > 0) {
          breakdown += `${boxes} Box (${boxes * 200} Pcs)`;
          if (remPcs > 0) {
            breakdown += ` + ${doz > 0 ? `${doz} Doz ` : ''}${loose > 0 ? `${loose} Pcs` : ''}`.trim();
          }
        } else {
          breakdown += `${Math.floor(qty / 12)} Doz ${qty % 12 > 0 ? `${qty % 12} Pcs` : ''}`.trim();
        }
        item.conversionNote = `${breakdown} (Total ${qty} Pcs)`;
      }
    }

    const price = Number(item.unitPrice) || 0;
    const priceOfQuantity = getConvertedLineAmount(qty, price, item.uom, item.secondaryUom, Number(item.ratePerSqft) || 0, rateDec);
    item.priceOfQuantity = priceOfQuantity;

    const discVal = Number(item.discountValue) || 0;
    const gstRate = Number(item.gstRate) || 0;

    const discAmt =
      item.discountType === 'percentage'
        ? parseFloat(((priceOfQuantity * discVal) / 100).toFixed(rateDec))
        : discVal;
    item.discountAmount = discAmt;

    const baseAmount = Math.max(0, priceOfQuantity - discAmt);
    const gstAmount = (baseAmount * gstRate) / 100;
    item.total = parseFloat((baseAmount + gstAmount).toFixed(rateDec));

    updated[index] = item;
    setLineItems(updated);
  };

  const applySizePreset = (index: number, l: number, w: number) => {
    recordHistory();
    const updated = [...lineItems];
    const item = { ...updated[index], length: l, width: w };
    if (!item.secondaryUom) return;
    const qtyDec = saleConfig.qtyDecimalPlaces ?? 2;
    const rateDec = saleConfig.rateDecimalPlaces ?? 2;

    const isChannel =
      item.secondaryUom === 'IN';
    const isDoorItem =
      !isChannel && (item.dimUnit === 'inch' || (item.itemName || '').toLowerCase().includes('door'));

    const sqftPerUnit = isChannel
      ? l
      : isDoorItem
      ? parseFloat(((l * w) / 144).toFixed(qtyDec))
      : parseFloat((l * w).toFixed(qtyDec));
    const qty = Number(item.quantity) || 0;
    item.sqftPerUnit = sqftPerUnit;
    item.totalSqft = parseFloat((qty * sqftPerUnit).toFixed(qtyDec));
    item.conversionNote = isChannel
      ? `1 ${item.uom} (${l}″) = ${sqftPerUnit} ${item.secondaryUom}`
      : isDoorItem
      ? `1 ${item.uom} (${l}″×${w}″ ÷ 144) = ${sqftPerUnit.toFixed(qtyDec)} ${item.secondaryUom}`
      : `1 ${item.uom} = ${sqftPerUnit.toFixed(qtyDec)} ${item.secondaryUom}`;

    if (Number(item.ratePerSqft) > 0) {
      item.unitPrice = parseFloat((sqftPerUnit * Number(item.ratePerSqft)).toFixed(rateDec));
    } else if (Number(item.unitPrice) > 0) {
      item.ratePerSqft = parseFloat((Number(item.unitPrice) / sqftPerUnit).toFixed(rateDec));
    }

    item.priceOfQuantity = parseFloat((qty * Number(item.unitPrice)).toFixed(rateDec));
    const discVal = Number(item.discountValue) || 0;
    const discAmt =
      item.discountType === 'percentage'
        ? parseFloat(((item.priceOfQuantity * discVal) / 100).toFixed(rateDec))
        : discVal;
    item.discountAmount = discAmt;
    const baseAmount = Math.max(0, item.priceOfQuantity - discAmt);
    item.total =
      parseFloat((baseAmount + (baseAmount * (Number(item.gstRate) || 0)) / 100).toFixed(rateDec));

    updated[index] = item;
    setLineItems(updated);
    playSound('calc');
  };

  // Apply header-level Discount 1 to all rows
  const handleGlobalDiscountChange = (type: 'flat' | 'percentage', valStr: string) => {
    setGlobalDiscountType(type);
    setGlobalDiscountValue(valStr);
    const val = parseFloat(valStr) || 0;
    setLineItems((prev) =>
      prev.map((row) => {
        const discAmt =
          type === 'percentage'
            ? Math.round(((row.priceOfQuantity * val) / 100) * 100) / 100
            : val;
        const base = Math.max(0, row.priceOfQuantity - discAmt);
        const total = Math.round((base + (base * (Number(row.gstRate) || 0)) / 100) * 100) / 100;
        return {
          ...row,
          discountType: type,
          discountValue: val,
          discountAmount: discAmt,
          total,
        };
      })
    );
  };

  const addLineItem = () => {
    recordHistory();
    setLineItems((prev) => [
      ...prev,
      createEmptyLineItem(
        globalLedger || 'Sale',
        globalDiscountType,
        parseFloat(globalDiscountValue) || 0,
        globalGstRate !== undefined ? globalGstRate : 0
      ),
    ]);
    playSound('add');
    showNotification('Added new line item (Enter)');
  };

  const openNextSaleItem = () => {
    const empty = lineItems.find((line) => !line.itemName.trim());
    const next = empty ?? createEmptyLineItem(
      globalLedger || 'Sale',
      globalDiscountType,
      parseFloat(globalDiscountValue) || 0,
      globalGstRate ?? 0
    );
    if (!empty) {
      recordHistory();
      setLineItems((previous) => [...previous, next]);
      playSound('add');
    }
    mobileRow.open(next.id);
    requestAnimationFrame(() => document.getElementById(`mobile-sale-item-${next.id}`)?.focus());
  };

  const removeLineItem = (index: number) => {
    recordHistory();
    playSound('delete');
    if (lineItems.length === 1) {
      setLineItems([
        createEmptyLineItem(
          globalLedger || 'Sale',
          globalDiscountType,
          parseFloat(globalDiscountValue) || 0,
          globalGstRate !== undefined ? globalGstRate : 0
        ),
      ]);
      setSelectedRows([]);
      showNotification('Cleared row');
      return;
    }
    setLineItems((prev) => prev.filter((_, i) => i !== index));
    setSelectedRows((prev) => prev.filter((i) => i !== index).map((i) => (i > index ? i - 1 : i)));
    showNotification('Deleted row (Ctrl+Z to undo)');
  };

  const handleDeleteSelectedRows = () => {
    const toDelete = new Set(selectedRowsRef.current);
    if (toDelete.size === 0 && activeRowIndexRef.current !== null && activeRowIndexRef.current >= 0) {
      toDelete.add(activeRowIndexRef.current);
    }
    if (toDelete.size === 0) return;

    recordHistory();
    const remaining = lineItemsRef.current.filter((_, idx) => !toDelete.has(idx));
    const nextList =
      remaining.length > 0
        ? remaining
        : [
            createEmptyLineItem(
              globalLedger || 'Sale',
              globalDiscountType || 'flat',
              parseFloat(globalDiscountValue) || 0,
              globalGstRate !== undefined ? globalGstRate : 0
            ),
          ];
    setLineItems(nextList);
    setSelectedRows([]);
    setActiveRowIndex(null);
    playSound('delete');
    showNotification(`Deleted ${toDelete.size} row(s) (Ctrl+Z to undo)`);
  };

  const handleDuplicateRow = (targetIdx?: number) => {
    const currentList = lineItemsRef.current;
    if (currentList.length === 0) return;
    let idx = targetIdx;
    if (idx === undefined || idx === null) {
      if (selectedRowsRef.current.length > 0) {
        idx = selectedRowsRef.current[selectedRowsRef.current.length - 1];
      } else if (activeRowIndexRef.current !== null && activeRowIndexRef.current >= 0) {
        idx = activeRowIndexRef.current;
      } else {
        idx = currentList.length - 1;
      }
    }
    if (idx < 0 || idx >= currentList.length) return;
    const source = currentList[idx];
    if (!source) return;

    recordHistory();
    const duplicated: LineItem = {
      ...JSON.parse(JSON.stringify(source)),
      id: String(Date.now() + Math.random()),
    };
    const nextList = [...currentList];
    nextList.splice(idx + 1, 0, duplicated);
    setLineItems(nextList);
    setActiveRowIndex(idx + 1);
    setSelectedRows([idx + 1]);
    playSound('duplicate');
    showNotification(`Duplicated row #${idx + 1} (Alt+D)`);
  };

  const toggleSelectAll = () => {
    if (selectedRows.length === lineItems.length && lineItems.length > 0) {
      setSelectedRows([]);
    } else {
      setSelectedRows(lineItems.map((_, idx) => idx));
    }
  };

  const toggleRowSelection = (idx: number) => {
    setSelectedRows((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
    setActiveRowIndex(idx);
  };

  const cycleFontSize = () => {
    setTableFontSize((prev) => {
      const next = prev === 'sm' ? 'md' : prev === 'md' ? 'lg' : 'sm';
      if (typeof window !== 'undefined') {
        localStorage.setItem('billing_font_size', next);
      }
      showNotification(`Table Text Size: ${next.toUpperCase()}`);
      return next;
    });
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('billing_sound_enabled', String(next));
      }
      showNotification(next ? 'Audio Feedback ON' : 'Audio Feedback Muted');
      return next;
    });
  };

  const evaluateMathExpression = (raw: string | number): number | null => {
    if (typeof raw === 'number') return null;
    if (!raw || typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!/[+\-*/]/.test(trimmed)) return null;
    if (!/^[\d\s+\-*/.()]+$/.test(trimmed)) return null;
    if (/[+\-*/]$/.test(trimmed)) return null;
    try {
      const sanitized = trimmed.replace(/[^0-9+\-*/.()]/g, '');
      if (/^[*/]/.test(sanitized)) return null;
      const fn = new Function(`'use strict'; return (${sanitized});`);
      const res = fn();
      if (typeof res === 'number' && !isNaN(res) && isFinite(res)) {
        return parseFloat(res.toFixed(saleConfig.rateDecimalPlaces ?? 2));
      }
    } catch {}
    return null;
  };

  const handleMathInputCommit = (rowIdx: number, field: keyof LineItem, rawVal: any) => {
    const line = lineItems[rowIdx];
    if (field === 'quantity' && isNailWeightLine(line) && parseNailDotQuantity(rawVal) !== null) {
      const quantity = salesQuantityToPrimary(line, rawVal);
      const display = getSalesQuantityDisplay({ ...line, quantity });
      updateLineField(rowIdx, 'quantity', display.quantity);
      return;
    }
    const evaluated = evaluateMathExpression(rawVal);
    if (evaluated !== null) {
      updateLineField(rowIdx, field === 'unitPrice' ? getSalesUnitPriceField(line) : field, evaluated);
      playSound('calc');
      showNotification(`Calculated: ${rawVal} = ${evaluated}`);
    }
  };

  const changeQuantityUom = (rowIdx: number, unit: string) => {
    if (!getSalesQuantityOptions(lineItems[rowIdx]).includes(unit as SalesQuantityUom)) return;
    recordHistory();
    setLineItems(previous => previous.map((line, index) => index === rowIdx ? { ...line, quantityUom: unit as SalesQuantityUom } : line));
    setQuantityInputs(previous => {
      const next = { ...previous };
      delete next[lineItems[rowIdx].id];
      return next;
    });
  };

  const handleFieldFocus = (rowIdx: number) => {
    setActiveRowIndex(rowIdx);
    if (!isEditingSessionRef.current) {
      recordHistory();
      isEditingSessionRef.current = true;
    }
  };

  const handleFieldBlur = () => {
    isEditingSessionRef.current = false;
  };

  const focusNumericField = (event: React.FocusEvent<HTMLInputElement>, row: number, field: 'quantity' | 'unitPrice' | 'ratePerSqft') => {
    handleFieldFocus(row);
    if (!window.matchMedia('(pointer: coarse)').matches && window.innerWidth >= 768) return;

    const input = event.currentTarget;
    if (/^0+(?:\.0+)?$/.test(input.value)) {
      updateLineField(row, field === 'unitPrice' ? getSalesUnitPriceField(lineItems[row]) : field, '');
    } else {
      input.select();
    }
  };

  useEffect(() => {
    if (loading || invoiceLoadError) return;
    const url = new URL(window.location.href);
    const newItemId = url.searchParams.get('newItemId');
    if (!newItemId || !items.some(({ id }) => id === newItemId)) return;

    const emptyRow = lineItems.findIndex((line) => !line.itemId && !line.itemName.trim());
    handleItemSelect(emptyRow === -1 ? lineItems.length : emptyRow, newItemId);
    url.searchParams.delete('newItemId');
    window.history.replaceState({}, '', url);
  });

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLElement>,
    rowIdx: number,
    colName: string
  ) => {
    if (window.matchMedia('(width < 768px)').matches) {
      if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (colName === 'quantity') {
          focusBillingField(rowIdx, 'unitPrice');
        } else if (colName === 'unitPrice' && lineItems[rowIdx].itemName && Number(lineItems[rowIdx].quantity) > 0) {
          openNextSaleItem();
        }
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      // Check for inline math expression evaluation
      const targetInput = e.currentTarget as HTMLInputElement;
      if (targetInput && targetInput.value) {
        const fieldMap: Record<string, keyof LineItem> = {
            length: 'length',
            width: 'width',
            quantity: 'quantity',
            ratePerSqft: 'ratePerSqft',
            unitPrice: 'unitPrice',
            discountValue: 'discountValue',
        };
        const field = fieldMap[colName];
        if (field) handleMathInputCommit(rowIdx, field, targetInput.value);
      }

      // Query all focusable grid elements tagged with data-grid-cell="true"
      const gridElements = Array.from(
        document.querySelectorAll<HTMLElement>('[data-grid-cell="true"]')
      );
      const currentIndex = gridElements.indexOf(e.currentTarget);
      if (currentIndex >= 0 && currentIndex < gridElements.length - 1) {
        const nextEl = gridElements[currentIndex + 1];
        nextEl.focus();
        if (nextEl instanceof HTMLInputElement) nextEl.select();
      } else {
        // Last element of the table: auto-add new row and focus its item select
        addLineItem();
        setTimeout(() => {
          const updatedGrid = Array.from(
            document.querySelectorAll<HTMLElement>('[data-grid-cell="true"]')
          );
          if (updatedGrid.length > currentIndex + 1) {
            const nextRowFirstCell = updatedGrid[currentIndex + 1];
            nextRowFirstCell.focus();
          }
        }, 60);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      if (e.currentTarget.tagName.toLowerCase() === 'select') return;
      e.preventDefault();
      const prevEl = document.querySelector<HTMLElement>(
        `[data-grid-row="${rowIdx - 1}"][data-grid-col="${colName}"]`
      );
      if (prevEl) {
        prevEl.focus();
        if (prevEl instanceof HTMLInputElement) prevEl.select();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      if (e.currentTarget.tagName.toLowerCase() === 'select') return;
      e.preventDefault();
      const nextEl = document.querySelector<HTMLElement>(
        `[data-grid-row="${rowIdx + 1}"][data-grid-col="${colName}"]`
      );
      if (nextEl) {
        nextEl.focus();
        if (nextEl instanceof HTMLInputElement) nextEl.select();
      }
      return;
    }
  };

  // Global Keyboard Shortcuts (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y, Alt+D, Delete, Enter, Escape, F1/?, Ctrl+S, Ctrl+P, Alt+C, Alt+L, Ctrl+D)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 1. ESCAPE: Close modals / previews / overlays
      if (e.key === 'Escape') {
        if (showShortcutsModal) {
          e.preventDefault();
          setShowShortcutsModal(false);
          return;
        }
        if (showBillPreview) {
          e.preventDefault();
          setShowBillPreview(false);
          return;
        }
        if (showChallanPreview) {
          e.preventDefault();
          setShowChallanPreview(false);
          return;
        }
        if (showChallanImportModal) {
          e.preventDefault();
          setShowChallanImportModal(false);
          return;
        }
        if (showAddPartyModal) {
          e.preventDefault();
          setShowAddPartyModal(false);
          return;
        }
        if (showAddItemModal) {
          e.preventDefault();
          setShowAddItemModal(false);
          return;
        }
        if (showAddLedgerModal) {
          e.preventDefault();
          setShowAddLedgerModal(false);
          return;
        }
        if (showAddBankModal) {
          e.preventDefault();
          setShowAddBankModal(false);
          return;
        }
        if (showAiModal) {
          e.preventDefault();
          setShowAiModal(false);
          return;
        }
        if (showYoutubeModal) {
          e.preventDefault();
          setShowYoutubeModal(false);
          return;
        }
        if (showSettingsModal) {
          e.preventDefault();
          setShowSettingsModal(false);
          return;
        }
        if (showBarcodeScanner) {
          e.preventDefault();
          setShowBarcodeScanner(false);
          return;
        }
        if (showDraftPromptModal) {
          e.preventDefault();
          setShowDraftPromptModal(false);
          return;
        }
        if (selectedRowsRef.current.length > 0) {
          e.preventDefault();
          setSelectedRows([]);
          return;
        }
      }

      // Check if user is typing inside text input
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';

      // 2. F1 or '?': Toggle keyboard shortcuts cheat sheet
      if (e.key === 'F1' || (!isInput && e.key === '?')) {
        e.preventDefault();
        setShowShortcutsModal((prev) => !prev);
        return;
      }

      // 3. CTRL + Z: Undo / Redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      // 4. CTRL + Y: Redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      // 5. ALT + D: Duplicate row
      if (e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateRow();
        return;
      }

      // 6. DELETE: Delete selected rows
      if (e.key === 'Delete') {
        if (!isInput || selectedRowsRef.current.length > 0) {
          if (selectedRowsRef.current.length > 0 || (activeRowIndexRef.current !== null && !isInput)) {
            e.preventDefault();
            handleDeleteSelectedRows();
            return;
          }
        }
      }

      // 7. System shortcuts:
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave(false, false);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handleOpenBillPreview();
        setTimeout(() => window.print(), 250);
      } else if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setShowDraftPromptModal(true);
      } else if (e.altKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setShowAddLedgerModal(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (!loading && !saving && !invoiceLoadError) {
          showNotification(saveCurrentDraft() ? 'Sale draft saved successfully! (Ctrl+D)' : 'Could not save the draft on this device.');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  // Named lines include one-off dispatch items without an Item Master ID.
  const billableLines = lineItems.filter((line) => Boolean(line.itemId || line.itemName?.trim()));
  const showHsnColumn = saleConfig.show_hsn_sac_code || Boolean(fromChallanNumber);
  const missingChallanDetails = fromChallanNumber ? lineItems.flatMap((line, row) => {
    if (!line.itemName?.trim()) return [];
    const hsn = !line.hsnCode?.trim();
    const price = !Number.isFinite(Number(line.unitPrice)) || Number(line.unitPrice) <= 0;
    return hsn || price ? [{ line, row, hsn, price }] : [];
  }) : [];

  const focusBillingField = (row: number, field: 'hsn' | 'unitPrice') => {
    const focus = () => {
      const input = document.querySelector<HTMLInputElement>(`[data-grid-row="${row}"][data-grid-col="${field}"]`);
      input?.focus();
      input?.select();
    };
    if (window.matchMedia('(width < 768px)').matches && lineItems[row]) {
      mobileRow.open(lineItems[row].id, field === 'hsn' || mobileRow.showMore(lineItems[row].id));
      requestAnimationFrame(focus);
    } else {
      focus();
    }
  };

  const totalQuantity = billableLines.reduce(
    (acc, curr) => acc + (Number(curr.quantity) || 0),
    0
  );
  const hasAnySecondary = billableLines.some((line) => Boolean(line.secondaryUom));
  const totalSecondarySum = billableLines.reduce(
    (acc, curr) => acc + (curr.secondaryUom ? Number(curr.totalSqft) || 0 : 0),
    0
  );

  const itemsTaxableValue = billableLines.reduce((acc, curr) => {
    const qtyPrice =
      Number(curr.priceOfQuantity) || (Number(curr.quantity) || 0) * (Number(curr.unitPrice) || 0);
    const disc = Number(curr.discountAmount) || 0;
    return acc + Math.max(0, qtyPrice - disc);
  }, 0);

  // Additional Charges Handlers
  const addAdditionalChargeRow = () => {
    setAdditionalCharges([
      ...additionalCharges,
      { ledgerId: '', type: 'flat', value: 0, amount: 0 },
    ]);
  };

  const updateAdditionalCharge = (idx: number, field: keyof AdditionalCharge, val: any) => {
    const updated = [...additionalCharges];
    const row = { ...updated[idx], [field]: val };
    if (row.type === 'percentage') {
      row.amount = Math.round(((itemsTaxableValue * (Number(row.value) || 0)) / 100) * 100) / 100;
    } else {
      row.amount = Number(row.value) || 0;
    }
    updated[idx] = row;
    setAdditionalCharges(updated);
  };

  const removeAdditionalCharge = (idx: number) => {
    if (additionalCharges.length === 1) {
      setAdditionalCharges([{ ledgerId: '', type: 'flat', value: 0, amount: 0 }]);
      return;
    }
    setAdditionalCharges(additionalCharges.filter((_, i) => i !== idx));
  };

  // Add / Less Handlers
  const addAddLessChargeRow = () => {
    setAddLessCharges([
      ...addLessCharges,
      {
        ledgerId: '',
        type: 'flat',
        value: 0,
        includeInAssessable: false,
        affectGstr1: true,
        amount: 0,
      },
    ]);
  };

  const updateAddLessCharge = (idx: number, field: keyof AddLessCharge, val: any) => {
    const updated = [...addLessCharges];
    const row = { ...updated[idx], [field]: val };
    if (row.type === 'percentage') {
      row.amount = Math.round(((itemsTaxableValue * (Number(row.value) || 0)) / 100) * 100) / 100;
    } else {
      row.amount = Number(row.value) || 0;
    }
    updated[idx] = row;
    setAddLessCharges(updated);
  };

  const removeAddLessCharge = (idx: number) => {
    if (addLessCharges.length === 1) {
      setAddLessCharges([
        {
          ledgerId: '',
          type: 'flat',
          value: 0,
          includeInAssessable: false,
          affectGstr1: true,
          amount: 0,
        },
      ]);
      return;
    }
    setAddLessCharges(addLessCharges.filter((_, i) => i !== idx));
  };

  const additionalChargesTotal = additionalCharges.reduce(
    (acc, c) => acc + (Number(c.amount) || 0),
    0
  );
  const printableCharges = getInvoiceCharges(additionalCharges);

  const addLessAssessableTotal = addLessCharges
    .filter((c) => c.includeInAssessable)
    .reduce((acc, c) => acc + (Number(c.amount) || 0), 0);

  const addLessNonAssessableTotal = addLessCharges
    .filter((c) => !c.includeInAssessable)
    .reduce((acc, c) => acc + (Number(c.amount) || 0), 0);

  const taxableValue = itemsTaxableValue + additionalChargesTotal + addLessAssessableTotal;

  const gstValue = Math.round(((taxableValue * (Number(globalGstRate) || 0)) / 100) * 100) / 100;

  const subTotal = taxableValue + gstValue + addLessNonAssessableTotal;
  const grandTotal = Math.max(0, Math.round((subTotal + Number(roundOff)) * 100) / 100);

  // Effective Paid and Balance Due Amounts
  const basePaidAmount = recordedPayments.length > 0
    ? recordedPayments.reduce((total, payment) => total + toPaise(payment.amount), 0) / 100
    : paymentStatus === 'Paid'
      ? grandTotal
      : paymentStatus === 'Unpaid'
      ? 0
      : Number(paidAmount) || 0;

  const paidPaise = additionalPayments.reduce((total, payment) => total + toPaise(payment.amount), toPaise(basePaidAmount));
  const effectivePaidAmount = paidPaise / 100;
  const effectiveDueAmount = Math.max(0, toPaise(grandTotal) - paidPaise) / 100;
  const effectivePaymentStatus = additionalPayments.length === 0 && recordedPayments.length === 0
    ? paymentStatus
    : paidPaise === 0 ? 'Unpaid' : effectiveDueAmount === 0 ? 'Paid' : 'Partially Paid';
  const latestPayment = additionalPayments.at(-1) ?? recordedPayments.at(-1);
  const effectivePaymentMode = latestPayment?.mode ?? paymentMode;
  const effectiveTransactionId = latestPayment ? latestPayment.reference || '' : transactionId;
  const effectiveUpiId = latestPayment ? latestPayment.upiId || '' : upiId;

  const updateAdditionalPayment = (id: string | undefined, changes: Partial<SalePayment>) => {
    setAdditionalPayments((payments) => payments.map((payment) => payment.id === id ? { ...payment, ...changes } : payment));
  };

  // Quick Add Party
  const handleCreateParty = async () => {
    if (!newPartyName.trim()) return;
    try {
      setSavingParty(true);
      const res = await fetch('/api/ledgers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newPartyName.trim(),
          phone: newPartyPhone.trim() || null,
          address: newPartyAddress.trim() || null,
          groupId:
            allLedgers.find((l) => l.group?.name === 'Customers')?.group?.id ||
            allLedgers[0]?.group?.id ||
            'cmv49w7ha001ir0ue508qlbpg',
          gstin: newPartyGstin.trim() || null,
        }),
      });
      const created = await res.json();
      if (!res.ok) {
        showNotification(created.error || 'Could not add party.');
        return;
      }
      if (created && created.id) {
        setUnlistedPartyName('');
        setParties((prev) => [...prev, created]);
        setAllLedgers((prev) => [...prev, created]);
        setSelectedPartyId(created.id);
        setPartyPhone(created.phone || '');
        setGstin(created.gstin || '');
        setBillingAddress(created.address || created.name);
        setNewPartyName('');
        setNewPartyPhone('');
        setNewPartyGstin('');
        setNewPartyAddress('');
        setShowAddPartyModal(false);
        showNotification('Party added successfully!');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingParty(false);
    }
  };

  // Quick Add Item
  const handleCreateItem = async () => {
    if (!newItemName.trim()) return;
    try {
      setSavingItem(true);
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newItemName.trim(),
          hsnCode: newItemHsnCode.trim() || getDefaultHsnCode(newItemName),
          groupId: newItemCategory || items[0]?.groupId || 'cmv49w7qd002wr0uewz4f93gp',
          primaryUomId:
            newItemPrimaryUom ||
            items.find((i) => i.primaryUom?.uqc === 'PCS')?.primaryUomId ||
            items[0]?.primaryUomId ||
            'cmv49w77i0000r0uehsg9w1k4',
          secondaryUom: newItemSecondaryUom || null,
          conversionRate: newItemSecondaryUom ? Number(newItemConversionRate) || 1.0 : 1.0,
          conversionSecondaryQty: newItemSecondaryUom ? Number(newItemConversionSecQty) || 1.0 : 1.0,
          mrp: Number(newItemPrice) || 0,
          primaryUomPrice: Number(newItemPrice) || 0,
        }),
      });
      const created = await res.json();
      if (created && created.id) {
        setItems((prev) => [...prev, created]);
        const emptyIdx = lineItems.findIndex((l) => !l.itemId);
        const targetIdx = emptyIdx >= 0 ? emptyIdx : lineItems.length - 1;
        // Immediately populate the row with the newly created item
        const updatedItems = [...items, created];
        setItems(updatedItems);
        setNewItemName('');
        setNewItemHsnCode('');
        setShowAddItemModal(false);
        setTimeout(() => {
          handleItemSelect(targetIdx, created.id);
        }, 50);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingItem(false);
    }
  };

  // Quick Add Bank
  const handleCreateBank = async () => {
    if (!newBankName.trim()) return;
    try {
      setSavingBank(true);
      const res = await fetch('/api/ledgers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newBankName.trim(),
          groupId:
            allLedgers.find((l) => l.group?.name === 'Bank')?.group?.id ||
            'cmv49w7gk001er0ueyxk673wy',
        }),
      });
      const created = await res.json();
      if (created && created.id) {
        setBankLedgers((prev) => [...prev, created]);
        setSelectedBank(created.name);
        setNewBankName('');
        setShowAddBankModal(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingBank(false);
    }
  };

  // AI Invoice Scanner Assistant
  const handleProcessAiInvoice = () => {
    if (!aiInvoiceText.trim()) return;
    setAiProcessing(true);
    setTimeout(() => {
      const lines = aiInvoiceText.split('\n');
      const partyLine = lines.find((l) => l.toLowerCase().includes('party:'));
      if (partyLine) {
        const pName = partyLine.split(':')[1]?.trim();
        const matched = parties.find((p) => p.name.toLowerCase().includes(pName.toLowerCase()));
        if (matched) {
          handleSelectParty(matched.id);
        } else {
          setBillingAddress(pName);
        }
      }

      const detectedLines: LineItem[] = [];
      lines.forEach((l, i) => {
        const foundItem = items.find((itm) => l.toLowerCase().includes(itm.name.toLowerCase()));
        if (foundItem) {
          const qtyMatch = l.match(/(\d+)\s*(pcs|btl|box|bags|kgs|sqf)?/i);
          const qty = qtyMatch ? parseInt(qtyMatch[1], 10) : 1;
          const primaryShort =
            getShortUom(foundItem.primaryUom?.uqc || foundItem.primaryUom?.name) || 'PCS';
          const secShort = getShortUom(foundItem.secondaryUom);
          const uPrice = foundItem.mrp || foundItem.primaryUomPrice || 100;
          const lineTotal = Math.round(qty * uPrice * (100 + globalGstRate)) / 100;

          if (secShort) {
            const len = secShort === 'SQF' ? 8 : 0;
            const wid = secShort === 'SQF' ? 4 : 0;
            const factor =
              secShort === 'SQF'
                ? 32
                : getSecondaryPerPrimary(primaryShort, secShort, foundItem.conversionRate, foundItem.conversionSecondaryQty);
            const rateSec = Math.round((uPrice / factor) * 100) / 100;
            detectedLines.push({
              id: String(Date.now() + i),
              itemId: foundItem.id,
              itemName: foundItem.name,
              ledgerId: 'Sale',
              ledgerName: 'Sale',
              uom: primaryShort,
              secondaryUom: secShort,
              length: len,
              width: wid,
              sqftPerUnit: factor,
              quantity: qty,
              totalSqft: qty * factor,
              ratePerSqft: rateSec,
              unitPrice: uPrice,
              priceOfQuantity: qty * uPrice,
              discountType: 'flat',
              discountValue: 0,
              discountAmount: 0,
              gstRate: globalGstRate,
              total: lineTotal,
              conversionNote: `1 ${primaryShort} = ${factor} ${secShort}`,
            });
          } else {
            detectedLines.push({
              id: String(Date.now() + i),
              itemId: foundItem.id,
              itemName: foundItem.name,
              ledgerId: 'Sale',
              ledgerName: 'Sale',
              uom: primaryShort,
              secondaryUom: '',
              length: 0,
              width: 0,
              sqftPerUnit: 0,
              quantity: qty,
              totalSqft: 0,
              ratePerSqft: 0,
              unitPrice: uPrice,
              priceOfQuantity: qty * uPrice,
              discountType: 'flat',
              discountValue: 0,
              discountAmount: 0,
              gstRate: globalGstRate,
              total: lineTotal,
            });
          }
        }
      });

      if (detectedLines.length > 0) {
        setLineItems(detectedLines);
      }

      setAiProcessing(false);
      setShowAiModal(false);
    }, 600);
  };

  const resetNewInvoice = (nextNumber: string) => {
    const currentUrl = new URL(window.location.href);
    const switchingRoute = ['edit', 'id', 'fromChallan', 'fromEstimate'].some((name) => currentUrl.searchParams.has(name));
    estimateSource.current = null;
    setInvoiceNumber(nextNumber);
    setEditingInvoiceId(null);
    setEditingInvoiceVersion(null);
    setSaleRequestId(newSaleRequestId());
    window.history.replaceState({}, '', switchingRoute ? '/company/sales/create?skipDraft=1' : '/company/sales/create');
    setInvoiceDate(getTodayIstDate());
    setInvoiceTimestamp(getIstTimestamp());
    setLineItems([createEmptyLineItem()]);
    setFromChallanNumber(null);
    setBillingAddress('');
    setShippingAddress('');
    setUnlistedPartyName('');
    setPartyPhone('');
    setCreditPeriod('');
    setPoNumber('');
    setPoDate('');
    setSelectedBank('');
    setTermsText('');
    setNotesText('');
    setUploadedFile('');
    setQuantityInputs({});
    setSelectedRows([]);
    setSelectedPartyId('');
    setGstin('');
    setAdditionalCharges([{ ledgerId: '', type: 'flat', value: 0, amount: 0 }]);
    setAddLessCharges([
      {
        ledgerId: '',
        type: 'flat',
        value: 0,
        includeInAssessable: false,
        affectGstr1: true,
        amount: 0,
      },
    ]);
    setRoundOff(0);
    setGlobalGstRate(0);
    setPaymentStatus('Unpaid');
    setPaymentMode('UPI');
    setPaidAmount(0);
    setPaymentDate(todayPaymentDate());
    setRecordedPayments([]);
    setAdditionalPayments([]);
    setAutoSyncTime(true);
    setUpiId('');
    setTransactionId('');
  };

  // Handle Save
  const handleSave = async (andNew = false, andPrint = false) => {
    if (saving || loading || invoiceLoadError) return;
    if (missingChallanDetails.length) {
      const first = missingChallanDetails[0];
      setErrorMsg('Complete the missing HSN/SAC codes and unit prices before saving this bill.');
      focusBillingField(first.row, first.hsn ? 'hsn' : 'unitPrice');
      return;
    }
    if (!invoiceNumber.trim()) {
      setErrorMsg('Invoice Number is required');
      return;
    }
    const finalIstDate = invoiceDate.trim();
    if (!finalIstDate) {
      setErrorMsg('Invoice Date is required');
      return;
    }
    const partyName = invoicePartyName;
    if (paymentStatus === 'Partially Paid' && recordedPayments.length === 0 &&
      (!parseSalePayment({ date: paymentDate, amount: basePaidAmount, mode: paymentMode }) ||
        basePaidAmount >= grandTotal)) {
      setErrorMsg('Enter a payment date and an amount greater than zero and below the invoice total.');
      return;
    }
    if (additionalPayments.some((payment) => !parseSalePayment(payment))) {
      setErrorMsg('Enter a valid date and positive amount for each additional payment.');
      return;
    }
    if (paidPaise > toPaise(grandTotal)) {
      setErrorMsg('Total payments cannot exceed the invoice total.');
      return;
    }

    try {
      setSaving(true);
      setErrorMsg('');

      saveCurrentDraft();
      const finalIstTimestamp = autoSyncTime ? getIstTimestamp() : (invoiceTimestamp || getIstTimestamp());
      const res = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceNumber,
          id: editingInvoiceId || undefined,
          createOnly: !editingInvoiceId,
          requestId: !editingInvoiceId ? saleRequestId : undefined,
          updatedAt: editingInvoiceVersion || undefined,
          autoGenerateChallan,
          invoiceDate: finalIstDate,
          partyName,
          taxableValue,
          cgst: gstValue / 2,
          sgst: gstValue / 2,
          igst: 0,
          roundOff,
          invoiceAmount: grandTotal,
          paidAmount: basePaidAmount,
          dueAmount: effectiveDueAmount,
          paymentStatus,
          paymentDate: paymentStatus === 'Partially Paid' && recordedPayments.length === 0 ? paymentDate : undefined,
          additionalPayments: additionalPayments.length > 0 ? additionalPayments : undefined,
          paymentMode: paymentStatus === 'Unpaid' ? null : paymentMode,
          upiId: paymentMode === 'UPI' ? upiId : null,
          transactionId:
            paymentMode === 'UPI' || paymentMode === 'Bank Transfer' || paymentMode === 'Cheque'
              ? transactionId
              : null,
          invoiceTime: finalIstTimestamp,
          fromChallanNumber: fromChallanNumber || undefined,
          itemsJson: JSON.stringify({
            items: billableLines.length ? billableLines : lineItems,
            additionalCharges,
            addLessCharges,
            billingAddress,
            shippingAddress,
            bank: selectedBank,
            termsText,
            notesText,
            partyPhone: partyPhone || undefined,
            phone: partyPhone || undefined,
            paymentStatus: effectivePaymentStatus,
            paymentMode: effectivePaymentMode,
            paidAmount: effectivePaidAmount,
            dueAmount: effectiveDueAmount,
            upiId: effectiveUpiId,
            transactionId: effectiveTransactionId,
            invoiceTimestamp: finalIstTimestamp,
            includeBankDetails,
          }),
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to save invoice');
      }

      const savedInvoice = await res.json();
      if (!savedInvoice.id || !savedInvoice.invoiceNumber || !savedInvoice.updatedAt) {
        throw new Error('Could not confirm the save. Your draft is kept.');
      }
      clearCurrentDraft();
      setInvoiceNumber(savedInvoice.invoiceNumber);
      setEditingInvoiceId(savedInvoice.id);
      setEditingInvoiceVersion(savedInvoice.updatedAt);
      setFromChallanNumber(null);
      estimateSource.current = null;

      // If party is selected and partyPhone is present, save phone and address permanently to party ledger
      if (selectedPartyId && selectedPartyId !== 'counter') {
        try {
          await fetch(`/api/ledgers/${selectedPartyId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              phone: partyPhone.trim() || undefined,
              address: billingAddress.trim() || undefined,
            }),
          });
        } catch (partySaveErr) {
          console.warn('Failed to auto-update party details during sale save:', partySaveErr);
        }
      }

      if (andPrint) {
        if (savedInvoice.paymentsJson) {
          setRecordedPayments(getSalePayments(savedInvoice));
          setAdditionalPayments([]);
        }
        setSalesList((prev) => [...prev.filter((sale) => sale.id !== savedInvoice.id), savedInvoice]);
        if (autoSyncTime) setInvoiceTimestamp(getIstTimestamp());
        setShowBillPreview(true);
        setTimeout(() => window.print(), 300);
        return;
      }

      if (andNew) {
        const currentSavedNum = savedInvoice.invoiceNumber;
        resetNewInvoice(savedInvoice.nextNumber);
        setSalesList((prev) => [...prev.filter((sale) => sale.id !== savedInvoice.id), savedInvoice]);
        alert(
          `Sale invoice #${currentSavedNum}${autoGenerateChallan ? ` and Delivery Challan #${currentSavedNum}` : ''} saved successfully!`
        );
      } else {
        router.push('/company/sales');
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading || invoiceLoadError) {
    return (
      <div className="p-6 text-sm text-zinc-700" role={invoiceLoadError ? 'alert' : 'status'}>
        {invoiceLoadError || 'Loading invoice…'}
      </div>
    );
  }

  return (
    <div className="delivery-challan-print-scope sale-editor min-h-full bg-[#f5f8fa] pb-[calc(8rem+env(safe-area-inset-bottom))] lg:pb-24 font-sans text-[#181c32] print:p-0 print:m-0 print:bg-white print:min-h-0 print:pb-0">
      {/* Website Edit Form & Modals (Hidden when printing so ONLY the Bill Preview is printed) */}
      <div className="print:hidden">
        {/* Profile Enhancement Alert Banner from Add Sale _ HisabKitab.html */}
        <div className="bg-[#fff8dd] border-b border-[#ffe58f] text-[#181c32] px-6 py-2.5 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <AlertTriangle size={15} className="text-[#f76600] shrink-0" />
          <span>
            Enhance Your Profile: Billing address, Dispatch address Etc.{' '}
            <Link
              href="/company/profile"
              className="text-[#4f158c] font-bold underline hover:text-[#f76600]"
            >
              Click Edit Profile
            </Link>{' '}
            To Get Started In HisabKitab!
          </span>
        </div>
      </div>

      <div className="px-4 pt-4 max-w-[1600px] mx-auto space-y-5">
        {errorMsg && (
          <div className="p-3 text-xs text-red-700 bg-red-50 rounded-[8px] border border-red-200 font-medium">
            {errorMsg}
          </div>
        )}

        {/* =====================================================================
            CARD 1: TOP CONTENT WRAPPER (Invoice Details, Party Details, Billing Address & Action Nav)
        ===================================================================== */}
        <div className="bg-white rounded-[8px] shadow-xs py-4 px-6 relative border border-zinc-200/70">
          {/* Top-Right Custom Nav Tab (Configuration Gear) */}
          <div className="flex flex-wrap items-center justify-end gap-2 lg:absolute lg:top-4 lg:right-6 mb-4 lg:mb-0 z-10">
            <button
              type="button"
              id="reactConfigurationModal"
              onClick={() => setShowSettingsModal(true)}
              title="Sale Configuration"
              className="h-[34px] min-w-[46px] px-2.5 border border-[#9f73ce] rounded-[6px] bg-white hover:bg-[#f6f3f9] text-[#181c32] hover:text-[#4f158c] flex items-center justify-center transition-colors cursor-pointer"
            >
              <HisabKitabGearSvg />
            </button>
          </div>

          {/* Restored Draft Banner */}
          {restoredDraftTime && (
            <div className="flex items-center justify-between px-4 py-2.5 bg-[#f6f3f9] border border-[#9f73ce] rounded-[8px] text-xs text-[#4f158c] shadow-2xs">
              <div className="flex items-center gap-2">
                <Bookmark size={15} className="shrink-0 text-[#4f158c]" />
                <span>
                  <strong>Draft restored</strong> (saved {restoredDraftTime}). Continue editing your sale invoice.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    let nextNumber: string;
                    try {
                      const response = await fetch('/api/document-number');
                      if (!response.ok) throw new Error('Could not load the next document number.');
                      nextNumber = (await response.json()).nextNumber;
                    } catch (error) {
                      setErrorMsg(error instanceof Error ? error.message : 'Could not load the next document number.');
                      return;
                    }
                    clearCurrentDraft();
                    resetNewInvoice(nextNumber);
                  }}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-white text-red-600 hover:bg-red-50 border border-red-300 rounded cursor-pointer transition-colors"
                >
                  Discard Draft
                </button>
                <button
                  type="button"
                  onClick={() => setRestoredDraftTime(null)}
                  className="text-zinc-400 hover:text-zinc-700 p-0.5 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {/* Converted from Delivery Challan Banner */}
          {fromChallanNumber && (
            <div className="bg-purple-50 border border-purple-200 rounded-[6px] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-purple-900 mb-2">
              <div className="flex items-center gap-2">
                <Truck size={15} className="text-[#4f158c] shrink-0" />
                <span>
                  Converted from Delivery Challan: <strong className="font-mono text-[#4f158c] font-bold">{fromChallanNumber}</strong>. Saved rates are filled from Item Master.
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const response = await fetch('/api/document-number');
                    if (!response.ok) throw new Error('Could not load the next document number.');
                    const numbering = await response.json();
                    setFromChallanNumber(null);
                    setEditingInvoiceId(null);
                    setEditingInvoiceVersion(null);
                    setSaleRequestId(newSaleRequestId());
                    setInvoiceNumber(numbering.nextNumber);
                  } catch (error) {
                    setErrorMsg(error instanceof Error ? error.message : 'Could not load the next document number.');
                  }
                }}
                className="text-[11px] text-purple-700 hover:text-red-600 font-semibold cursor-pointer underline ml-auto"
                title="Unlink this challan if you want to create a standalone invoice"
              >
                Unlink Challan
              </button>
            </div>
          )}
          {missingChallanDetails.length > 0 && (
            <div className="mb-3 rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <p className="font-bold">Complete the billing details before saving</p>
              <ul className="mt-2 max-h-36 space-y-1 overflow-auto">
                {missingChallanDetails.map(({ line, row, hsn, price }) => (
                  <li key={line.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium">Line {row + 1} · {line.itemName}</span>
                    {hsn && (
                      <button type="button" onClick={() => focusBillingField(row, 'hsn')} className="font-semibold underline underline-offset-2">
                        Add HSN/SAC
                      </button>
                    )}
                    {price && (
                      <button type="button" onClick={() => focusBillingField(row, 'unitPrice')} className="font-semibold underline underline-offset-2">
                        Enter unit price
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Single-Row Layout (Invoice Number, Invoice Date, Party, Billing Address & Delivery Challan Checkbox) */}
          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            {/* 1. Invoice Number */}
            <div className="relative h-[40px] w-full sm:w-[145px] lg:w-[155px]">
              <label className="absolute -top-2.5 left-3 bg-white px-1 text-[11.5px] font-medium text-[#4f158c] z-10 whitespace-nowrap flex items-center gap-1">
                <span>Invoice Number</span> <span className="text-red-500">*</span>
                {salesList.some((s) => s.invoiceNumber === invoiceNumber) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = salesList.find((sale) => sale.invoiceNumber === invoiceNumber);
                      if (!target) return;
                      const url = `/company/sales/create?edit=${encodeURIComponent(target.id)}`;
                      if (target.id === editingInvoiceId) window.location.assign(`${url}&skipDraft=1`);
                      else router.push(url);
                    }}
                    className="text-[9.5px] font-bold text-amber-700 bg-amber-100 hover:bg-amber-200 px-1 rounded border border-amber-300 cursor-pointer"
                    title="Click to load this existing invoice's details to edit"
                  >
                    Edit (Load)
                  </button>
                )}
              </label>
              <input
                type="text"
                required
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                readOnly
                title="Shared with delivery challans. Assigned when saved."
                className="w-full h-[40px] px-3 text-[13px] border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
              />
            </div>

            {/* 2. Invoice Date */}
            <div className="relative h-[40px] w-full sm:w-[185px] lg:w-[195px]">
              <label className="absolute -top-2.5 left-3 bg-white px-1 text-[11.5px] font-medium text-[#4f158c] z-10 flex items-center gap-1 whitespace-nowrap">
                <span>Invoice Date</span> <span className="text-red-500">*</span>
                <button
                  type="button"
                  onClick={() => setInvoiceDate(getTodayIstDate())}
                  hidden={Boolean(fromChallanNumber || estimateSource.current)}
                  title="Set to today's date in IST"
                  className="text-[10px] text-[#4f158c] hover:underline font-semibold ml-1 cursor-pointer"
                >
                  (Today)
                </button>
              </label>
              <input
                type="text"
                required
                value={invoiceDate}
                readOnly={Boolean(fromChallanNumber || estimateSource.current)}
                onChange={(e) => setInvoiceDate(e.target.value)}
                placeholder="DD-MM-YYYY"
                className="w-full h-[40px] px-3 text-[13px] border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
              />
            </div>

            {/* 3. Party Details */}
            <div className="relative h-[40px] w-full sm:w-[250px] lg:w-[270px]">
              <label className="absolute -top-2.5 left-3 bg-white px-1 text-[11.5px] font-medium text-[#4f158c] z-10 whitespace-nowrap">
                Party <span className="text-red-500">*</span>
              </label>
              <div className="flex items-center h-[40px]">
                <select
                  value={selectedPartyId}
                  onChange={(e) => handleSelectParty(e.target.value)}
                  className="w-full h-[40px] px-3 text-[12.5px] border border-[#6f6f6f] rounded-l-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c] cursor-pointer"
                >
                  <option value="">{unlistedPartyName || 'Select Party'}</option>
                  <option value="counter">Counter Sales (Cash / Walk-in)</option>
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.phone ? `(${p.phone})` : ''} {p.gstin ? `[${p.gstin}]` : ''}
                    </option>
                  ))}
                </select>
                {selectedPartyId && selectedPartyId !== 'counter' && (
                  <button
                    type="button"
                    onClick={handleOpenEditParty}
                    title="Edit Party Details (Name, Phone, GSTIN, Address)"
                    className="h-[40px] px-2.5 border border-l-0 border-[#6f6f6f] bg-white hover:bg-purple-50 text-[#4f158c] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <Edit size={13} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAddPartyModal(true)}
                  title="Add New Party"
                  className="h-[40px] px-2.5 border border-l-0 border-[#6f6f6f] rounded-r-[6px] bg-white hover:bg-[#f6f3f9] text-[#181c32] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <Plus size={15} strokeWidth={2.5} />
                </button>
              </div>
            </div>

            {/* 3b. Phone Number (Always visible and directly editable) */}
            <div className="relative h-[40px] w-full sm:w-[165px] lg:w-[175px]">
              <label className="absolute -top-2.5 left-3 bg-white px-1 text-[11.5px] font-medium text-[#4f158c] z-10 whitespace-nowrap flex items-center gap-1">
                <span>Phone / WhatsApp</span>
                {selectedPartyId && selectedPartyId !== 'counter' && partyPhone && (
                  <span className="text-[9px] text-emerald-600 font-bold" title="Saved to Contact">✓</span>
                )}
              </label>
              <div className="relative flex items-center h-[40px]">
                <input
                  type="tel"
                  value={partyPhone}
                  onChange={(e) => setPartyPhone(e.target.value)}
                  onBlur={async () => {
                    if (selectedPartyId && selectedPartyId !== 'counter' && partyPhone.trim()) {
                      try {
                        await fetch(`/api/ledgers/${selectedPartyId}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ phone: partyPhone.trim() }),
                        });
                        setParties((prev) =>
                          prev.map((p) => (p.id === selectedPartyId ? { ...p, phone: partyPhone.trim() } : p))
                        );
                        showNotification('Phone saved permanently to contact!');
                      } catch {}
                    }
                  }}
                  placeholder="10-digit number"
                  className="w-full h-[40px] px-3 text-[12.5px] font-mono border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                />
              </div>
            </div>

            {/* 4. Billing Address */}
            <div className="relative h-[40px] flex-1 min-w-[200px] max-w-[340px]">
              <label className="absolute -top-2.5 left-3 bg-white px-1 text-[11.5px] font-medium text-[#4f158c] z-10 flex items-center gap-1.5 whitespace-nowrap">
                <span>Billing Address</span>
                <button
                  type="button"
                  onClick={() => setEditingBillingAddress(!editingBillingAddress)}
                  className="text-[#4f158c] hover:text-[#f76600] cursor-pointer"
                  title="Edit Billing Address"
                >
                  <Edit size={11} />
                </button>
              </label>
              {editingBillingAddress ? (
                <input
                  type="text"
                  value={billingAddress}
                  onChange={(e) => setBillingAddress(e.target.value)}
                  onBlur={() => setEditingBillingAddress(false)}
                  placeholder="Enter billing address..."
                  className="w-full h-[40px] px-3 text-[12.5px] border border-[#9f73ce] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:ring-1 focus:ring-[#4f158c]"
                  autoFocus
                />
              ) : (
                <div
                  onClick={() => setEditingBillingAddress(true)}
                  title={billingAddress ? `${billingAddress} (Click to edit)` : 'Click to enter address'}
                  className="w-full h-[40px] px-3 border border-[#6f6f6f] rounded-[6px] bg-[#f6f3f9]/50 text-[#181c32] text-[12.5px] flex items-center justify-between cursor-pointer hover:border-[#4f158c] transition-colors"
                >
                  <span className="truncate">{billingAddress || 'No address specified'}</span>
                  <Edit size={12} className="text-zinc-400 shrink-0 ml-1" />
                </div>
              )}
            </div>

            {/* 5. Auto-Generate Delivery Challan Checkbox */}
            <label
              title="When checked, saving this sale will also automatically save a Delivery Challan with the same invoice number and item quantities"
              className="flex items-center gap-2 h-[40px] px-3 bg-[#f6f3f9] border border-[#9f73ce]/60 hover:bg-[#ece6f6] rounded-[6px] cursor-pointer transition-colors select-none shrink-0"
            >
              <input
                type="checkbox"
                checked={autoGenerateChallan}
                onChange={(e) => setAutoGenerateChallan(e.target.checked)}
                className="w-4 h-4 text-[#4f158c] rounded border-zinc-400 focus:ring-[#4f158c] cursor-pointer accent-[#4f158c]"
              />
              <span className="text-[12px] font-semibold text-[#4f158c] flex items-center gap-1.5 whitespace-nowrap">
                <Truck size={13} />
                <span>Delivery Challan</span>
              </span>
            </label>

            {/* 6. Import from Delivery Challan Button */}
            <button
              type="button"
              onClick={() => setShowChallanImportModal(true)}
              title="Import items and customer from an unbilled Delivery Challan"
              className="flex items-center gap-1.5 h-[40px] px-3 bg-[#f6f3f9] hover:bg-[#ece6f6] text-[#4f158c] border border-[#9f73ce]/60 rounded-[6px] text-[12px] font-semibold cursor-pointer transition-colors select-none shrink-0"
            >
              <FileText size={13} />
              <span>Import Challan</span>
              {unbilledChallans.length > 0 && (
                <span className="bg-[#4f158c] text-white rounded-full px-1.5 py-0.2 text-[10px] font-bold">
                  {unbilledChallans.length}
                </span>
              )}
            </button>

            {/* Configurable Fields (Flow inline in row) */}
            {saleConfig.show_credit_period && (
              <div className="relative h-[40px] w-full sm:w-[130px]">
                <label className="absolute -top-2.5 left-3 bg-white px-1 text-[11.5px] font-medium text-[#4f158c] z-10 whitespace-nowrap">
                  Credit (Days)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={creditPeriod}
                  onChange={(e) => setCreditPeriod(e.target.value)}
                  placeholder="30"
                  className="w-full h-[40px] px-3 text-[12.5px] border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                />
              </div>
            )}

            {saleConfig.show_purchase_order_number_and_date && (
              <>
                <div className="relative h-[40px] w-full sm:w-[140px]">
                  <label className="absolute -top-2.5 left-3 bg-white px-1 text-[11.5px] font-medium text-[#4f158c] z-10 whitespace-nowrap">
                    PO Number
                  </label>
                  <input
                    type="text"
                    value={poNumber}
                    onChange={(e) => setPoNumber(e.target.value)}
                    className="w-full h-[40px] px-3 text-[12.5px] border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                  />
                </div>
                <div className="relative h-[40px] w-full sm:w-[140px]">
                  <label className="absolute -top-2.5 left-3 bg-white px-1 text-[11.5px] font-medium text-[#4f158c] z-10 whitespace-nowrap">
                    PO Date
                  </label>
                  <input
                    type="text"
                    value={poDate}
                    onChange={(e) => setPoDate(e.target.value)}
                    placeholder="DD-MM-YYYY"
                    className="w-full h-[40px] px-3 text-[12.5px] border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                  />
                </div>
              </>
            )}

            {saleConfig.show_shipping_address && (
              <div className="relative h-[40px] flex-1 min-w-[200px] max-w-[300px]">
                <label className="absolute -top-2.5 left-3 bg-white px-1 text-[11.5px] font-medium text-[#4f158c] z-10 whitespace-nowrap">
                  Shipping Address
                </label>
                <input
                  type="text"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Shipping address..."
                  className="w-full h-[40px] px-3 text-[12.5px] border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                />
              </div>
            )}
          </div>
        </div>

        {/* =====================================================================
            CARD 2: ITEM DETAILS CARD (.items-details-card & .sales-table)
            - Sq.Ft / Secondary Unit conversion ONLY happens when a secondary unit is given on the item!
            - Otherwise shows Primary Unit only (shortform, mostly PCS) and keeps Secondary columns empty.
        ===================================================================== */}
        <div className="bg-white rounded-[8px] shadow-xs border border-zinc-200/70 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 pb-2 px-6">
            <div className="flex items-center gap-3">
              <h5 className="text-[15px] font-semibold text-[#181c32] mb-0">Item Details</h5>
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                title="Admin Setting: Configure Decimal Places for Quantity & Rate"
                className="px-2 py-0.5 bg-[#f6f3f9] hover:bg-[#ede5f7] border border-[#9f73ce]/60 text-[#4f158c] rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Calculator size={11} />
                <span>
                  Decimals: Qty({saleConfig.qtyDecimalPlaces ?? 2}), Rate({saleConfig.rateDecimalPlaces ?? 2})
                </span>
              </button>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2 lg:gap-4">
              <button
                type="button"
                onClick={() => setShowBarcodeScanner(true)}
                title="Click here to use the barcode scanner to select items."
                className="px-2.5 py-1.5 border border-[#4f158c] text-[#4f158c] hover:bg-[#4f158c] hover:text-white rounded-[6px] transition-colors cursor-pointer flex items-center justify-center"
              >
                <Barcode size={16} />
              </button>

              <label
                htmlFor="itemInvoice"
                className="flex items-center gap-2 text-[13px] font-medium text-[#181c32] cursor-pointer"
              >
                <span>Item Invoice</span>
                <input
                  id="itemInvoice"
                  name="sales_item_type"
                  type="radio"
                  value="item"
                  checked={invoiceMode === 'item'}
                  onChange={() => setInvoiceMode('item')}
                  className="w-4 h-4 accent-[#4f158c] cursor-pointer"
                />
              </label>

              <label
                htmlFor="accountingInvoice"
                className="flex items-center gap-2 text-[13px] font-medium text-[#181c32] cursor-pointer"
              >
                <span>Accounting Invoice</span>
                <input
                  id="accountingInvoice"
                  name="sales_item_type"
                  type="radio"
                  value="accounting"
                  checked={invoiceMode === 'accounting'}
                  onChange={() => setInvoiceMode('accounting')}
                  className="w-4 h-4 accent-[#4f158c] cursor-pointer"
                />
              </label>

              {/* GST % Textbox in Sales (Not in column) */}
              <div className="flex items-center gap-1.5 bg-[#f6f3f9] px-2.5 py-1 rounded-[6px] border border-[#b5b5c3]/60">
                <span className="text-[12px] font-bold text-[#4f158c]">GST:</span>
                <div className="flex items-center w-[75px] h-[28px] bg-white border border-[#6f6f6f] rounded overflow-hidden focus-within:border-[#4f158c]">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={globalGstRate === 0 ? '' : globalGstRate}
                    onChange={(e) => handleGlobalGstChange(parseFloat(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full h-full px-1.5 text-right font-mono font-bold text-[12px] text-[#181c32] focus:outline-none"
                  />
                  <span className="px-1.5 text-[11px] font-bold text-zinc-500 bg-zinc-100 h-full flex items-center border-l border-zinc-300">
                    %
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ACCESSIBILITY & POWER-USER TOOLBAR */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b transition-colors ${
              highContrastMode ? 'bg-black text-white border-black' : 'bg-[#faf8fd] border-[#b5b5c3]/40'
            }`}
          >
            {/* Left Actions: Undo, Redo, Delete Selected, Duplicate, Add Row */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {/* Undo Button */}
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoCount === 0}
                title="Undo last action (Ctrl + Z)"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] font-medium transition-all ${
                  undoCount > 0
                    ? highContrastMode
                      ? 'bg-zinc-800 text-yellow-300 hover:bg-zinc-700 cursor-pointer border border-yellow-400'
                      : 'bg-white hover:bg-[#f6f3f9] text-[#4f158c] border border-[#b5b5c3] shadow-2xs cursor-pointer'
                    : 'opacity-40 cursor-not-allowed text-zinc-400 border border-transparent'
                }`}
              >
                <Undo2 size={13} strokeWidth={2.5} />
                <span>Undo</span>
                {undoCount > 0 && (
                  <span
                    className={`px-1 py-0.2 text-[10px] rounded-full font-bold ${
                      highContrastMode ? 'bg-yellow-400 text-black' : 'bg-[#4f158c] text-white'
                    }`}
                  >
                    {undoCount}
                  </span>
                )}
              </button>

              {/* Redo Button */}
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoCount === 0}
                title="Redo action (Ctrl + Shift + Z or Ctrl + Y)"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] font-medium transition-all ${
                  redoCount > 0
                    ? highContrastMode
                      ? 'bg-zinc-800 text-yellow-300 hover:bg-zinc-700 cursor-pointer border border-yellow-400'
                      : 'bg-white hover:bg-[#f6f3f9] text-[#4f158c] border border-[#b5b5c3] shadow-2xs cursor-pointer'
                    : 'opacity-40 cursor-not-allowed text-zinc-400 border border-transparent'
                }`}
              >
                <Redo2 size={13} strokeWidth={2.5} />
                <span>Redo</span>
                {redoCount > 0 && (
                  <span
                    className={`px-1 py-0.2 text-[10px] rounded-full font-bold ${
                      highContrastMode ? 'bg-yellow-400 text-black' : 'bg-[#4f158c] text-white'
                    }`}
                  >
                    {redoCount}
                  </span>
                )}
              </button>

              <div className={`h-4 w-px mx-0.5 ${highContrastMode ? 'bg-zinc-700' : 'bg-zinc-300'}`} />

              {/* Delete Selected Rows Button */}
              <button
                type="button"
                onClick={handleDeleteSelectedRows}
                disabled={selectedRows.length === 0}
                title="Delete Selected Rows (Delete key)"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] font-medium transition-all ${
                  selectedRows.length > 0
                    ? highContrastMode
                      ? 'bg-red-600 text-white font-bold hover:bg-red-700 cursor-pointer border border-white'
                      : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-300 shadow-2xs cursor-pointer'
                    : 'opacity-40 cursor-not-allowed text-zinc-400 border border-transparent'
                }`}
              >
                <Trash2 size={13} strokeWidth={2.2} />
                <span>Delete {selectedRows.length > 0 ? `(${selectedRows.length})` : 'Selected'}</span>
              </button>

              {/* Duplicate Row Button */}
              <button
                type="button"
                onClick={() => handleDuplicateRow()}
                title="Duplicate active/selected row (Alt + D)"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] font-medium transition-all ${
                  highContrastMode
                    ? 'bg-zinc-800 text-white hover:bg-zinc-700 border border-zinc-600 cursor-pointer'
                    : 'bg-white hover:bg-[#f6f3f9] text-zinc-700 hover:text-[#4f158c] border border-[#b5b5c3] shadow-2xs cursor-pointer'
                }`}
              >
                <Copy size={13} strokeWidth={2.2} />
                <span>Duplicate (Alt+D)</span>
              </button>

              {/* Add Row Button */}
              <button
                type="button"
                onClick={addLineItem}
                title="Add new line item (Enter at end)"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] font-medium transition-all ${
                  highContrastMode
                    ? 'bg-white text-black font-bold hover:bg-zinc-200 cursor-pointer'
                    : 'bg-[#4f158c] hover:bg-[#3d106d] text-white shadow-2xs cursor-pointer'
                }`}
              >
                <Plus size={13} strokeWidth={2.5} />
                <span>Add Row</span>
              </button>
            </div>

            {/* Right Tools: High Contrast, Font Scaler, Audio Toggle, Shortcuts Modal */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {/* High Contrast / Counter Mode Toggle */}
              <button
                type="button"
                onClick={toggleHighContrast}
                aria-pressed={highContrastMode}
                title="Toggle High Contrast across the ERP"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] font-medium transition-all cursor-pointer ${
                  highContrastMode
                    ? 'bg-yellow-400 text-black font-bold ring-2 ring-yellow-300 shadow-xs'
                    : 'bg-white hover:bg-[#f6f3f9] text-zinc-700 border border-[#b5b5c3] shadow-2xs'
                }`}
              >
                <Eye size={13} strokeWidth={2.2} />
                <span>{highContrastMode ? 'High Contrast: ON' : 'High Contrast'}</span>
              </button>

              {/* Font Size Scaling Toggle */}
              <div
                className={`inline-flex items-center rounded-[5px] p-0.5 border ${
                  highContrastMode ? 'bg-zinc-900 border-zinc-700 text-white' : 'bg-white border-[#b5b5c3]'
                }`}
              >
                <span className="px-1 text-[10px] text-zinc-400 font-bold select-none">Size:</span>
                {(['sm', 'md', 'lg'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => {
                      setTableFontSize(sz);
                      if (typeof window !== 'undefined') localStorage.setItem('billing_font_size', sz);
                      showNotification(`Table Text Size: ${sz.toUpperCase()}`);
                    }}
                    className={`px-1.5 py-0.5 text-[10.5px] rounded font-bold cursor-pointer transition-colors ${
                      tableFontSize === sz
                        ? highContrastMode
                          ? 'bg-white text-black'
                          : 'bg-[#4f158c] text-white'
                        : highContrastMode
                        ? 'text-zinc-400 hover:text-white'
                        : 'text-zinc-600 hover:bg-zinc-100'
                    }`}
                  >
                    {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
                  </button>
                ))}
              </div>

              {/* Sound Feedback Toggle */}
              <button
                type="button"
                onClick={toggleSound}
                title={soundEnabled ? 'Audio feedback is ON (Click to Mute)' : 'Audio feedback is Muted (Click to Enable)'}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-[5px] font-medium transition-all cursor-pointer ${
                  soundEnabled
                    ? highContrastMode
                      ? 'bg-zinc-800 text-green-400 border border-green-500'
                      : 'bg-white hover:bg-[#f6f3f9] text-[#4f158c] border border-[#b5b5c3] shadow-2xs'
                    : 'bg-zinc-100 text-zinc-400 border border-zinc-200 opacity-70'
                }`}
              >
                {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
                <span className="text-[11px]">{soundEnabled ? 'Audio' : 'Muted'}</span>
              </button>

              {/* Keyboard Shortcuts Cheat Sheet Button */}
              <button
                type="button"
                onClick={() => setShowShortcutsModal(true)}
                title="Keyboard Shortcuts Guide (Press F1 or ?)"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] font-medium transition-all cursor-pointer ${
                  highContrastMode
                    ? 'bg-zinc-800 text-yellow-300 border border-yellow-400 hover:bg-zinc-700'
                    : 'bg-[#f6f3f9] hover:bg-[#ede6f7] text-[#4f158c] border border-[#9f73ce]/60 shadow-2xs font-semibold'
                }`}
              >
                <Keyboard size={13} strokeWidth={2.2} />
                <span>Shortcuts (F1)</span>
              </button>
            </div>
          </div>

          <div className="sale-lines-scroll overflow-x-auto">
            <table
              className={`sale-lines w-full border-collapse text-left min-w-[1000px] transition-all ${
                highContrastMode ? 'border-2 border-black bg-white' : ''
              } ${
                tableFontSize === 'sm' ? 'text-[11px]' : tableFontSize === 'lg' ? 'text-[13.5px]' : 'text-xs'
              }`}
            >
              <thead>
                <tr
                  className={`${
                    highContrastMode
                      ? 'bg-black text-white font-extrabold text-[13px] border-b-2 border-black'
                      : 'bg-[#4f158c] text-white font-semibold text-[12px]'
                  }`}
                >
                  <th
                    className={`py-2 px-1.5 border text-center w-[78px] select-none ${
                      highContrastMode ? 'border-black' : 'border-[#b5b5c3]/40'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <input
                        type="checkbox"
                        checked={lineItems.length > 0 && selectedRows.length === lineItems.length}
                        onChange={toggleSelectAll}
                        title="Select All / Deselect All Rows"
                        className="w-3.5 h-3.5 cursor-pointer accent-[#4f158c]"
                      />
                      <span className="text-[11px]">#</span>
                    </div>
                  </th>
                  <th
                    data-sale-field="item-heading"
                    className={`py-2.5 px-3 border text-center min-w-[200px] ${
                      highContrastMode ? 'border-black' : 'border-[#b5b5c3]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>Item</span>
                      <button
                        type="button"
                        onClick={() => setShowDraftPromptModal(true)}
                        aria-label="Add item to Item Master"
                        title="Add New Item in Item Master (Alt + C)"
                        className="flex size-8 shrink-0 items-center justify-center rounded border border-white/60 bg-white text-[#4f158c] hover:bg-purple-50"
                      >
                        <Plus size={15} strokeWidth={2.5} />
                      </button>
                    </div>
                  </th>

                  {/* HSN/SAC Code Column */}
                  {showHsnColumn && (
                    <th
                      className={`py-2.5 px-2 border text-center w-[85px] ${
                        highContrastMode ? 'border-black' : 'border-[#b5b5c3]/40'
                      }`}
                    >
                      HSN/SAC
                    </th>
                  )}

                  {/* Primary UOM Column (Shortform, mostly PCS) */}
                  <th
                    className={`py-2.5 px-2 border text-center w-[88px] ${
                      highContrastMode ? 'border-black' : 'border-[#b5b5c3]/40'
                    }`}
                  >
                    UOM
                  </th>

                  {/* Secondary Unit Column (Empty unless a Secondary Unit is given on the item!) */}
                  <th
                    className={`py-2.5 px-2 border text-center w-[142px] ${
                      highContrastMode ? 'border-black bg-zinc-900' : 'border-[#b5b5c3]/40 bg-[#3f1072]'
                    }`}
                  >
                    Sec. UOM
                  </th>

                  <th
                    className={`py-2.5 px-2 border text-center w-[95px] ${
                      highContrastMode ? 'border-black' : 'border-[#b5b5c3]/40'
                    }`}
                  >
                    Quantity
                  </th>

                  {/* Rate per Secondary Unit / Sq.Ft (Empty unless a Secondary Unit is given on the item!) */}
                  <th
                    className={`py-2.5 px-2 border text-center w-[115px] ${
                      highContrastMode ? 'border-black bg-zinc-900' : 'border-[#b5b5c3]/40 bg-[#3f1072]'
                    }`}
                  >
                    Rate / Sec. UOM
                  </th>

                  {/* Unit Price (Primary Unit Rate & Price of Quantity) */}
                  <th
                    className={`py-2.5 px-2 border text-center w-[140px] ${
                      highContrastMode ? 'border-black' : 'border-[#b5b5c3]/40'
                    }`}
                  >
                    Unit Price
                  </th>

                  {/* Discount 1 with In-Header ₹ / % Dropdown + Input */}
                  {saleConfig.show_discount_1 && (
                    <th
                      data-sale-field="global-discount"
                      className={`py-2 px-2 border text-center w-[130px] ${
                        highContrastMode ? 'border-black' : 'border-[#b5b5c3]/40'
                      }`}
                    >
                      <div className="flex flex-col items-center gap-1">
                        <span className="leading-none">Discount 1</span>
                        <div className="flex items-center w-full h-[20px] bg-white rounded-[4px] overflow-hidden">
                          <select
                            value={globalDiscountType === 'percentage' ? '%' : '₹'}
                            onChange={(e) =>
                              handleGlobalDiscountChange(
                                e.target.value === '%' ? 'percentage' : 'flat',
                                globalDiscountValue
                              )
                            }
                            className="h-full bg-zinc-100 text-[#181c32] text-[10px] font-semibold px-1 border-r border-zinc-300 focus:outline-none cursor-pointer"
                          >
                            <option value="₹">₹</option>
                            <option value="%">%</option>
                          </select>
                          <input
                            type="number"
                            step="0.01"
                            value={globalDiscountValue}
                            onChange={(e) =>
                              handleGlobalDiscountChange(globalDiscountType, e.target.value)
                            }
                            placeholder="0"
                            className="w-full h-full px-1 text-right text-[10px] text-[#181c32] font-normal focus:outline-none"
                          />
                        </div>
                      </div>
                    </th>
                  )}

                  <th
                    className={`py-2.5 px-2.5 border text-center w-[120px] ${
                      highContrastMode ? 'border-black' : 'border-[#b5b5c3]/40'
                    }`}
                  >
                    Total
                  </th>
                </tr>
              </thead>

              <tbody>
                {lineItems.map((line, idx) => {
                  const weightLine = isNailWeightLine(line);
                  const quantityOptions = getSalesQuantityOptions(line);
                  const managedQuantity = quantityOptions.length > 0;
                  const quantityDisplay = getSalesQuantityDisplay(line);
                  const quantityDraft = quantityInputs[line.id];
                  const quantityInput = managedQuantity && quantityDraft?.quantity === line.quantity && quantityDraft.itemId === line.itemId && quantityDraft.uom === quantityDisplay.uom
                    ? quantityDraft.text : quantityDisplay.quantity;
                  const priceUnitSuffix = getSalesPriceUnitSuffix(line);
                  const priceDisplay = getSalesUnitPriceDisplay(line);
                  const hasSecondary = Boolean(line.secondaryUom) && !managedQuantity;
                  const isChannelItem =
                    line.secondaryUom === 'IN';
                  const isSqfSecondary = !isChannelItem && line.secondaryUom === 'SQF';
                  const isDoorItem =
                    !isChannelItem &&
                    (line.dimUnit === 'inch' || (line.itemName || '').toLowerCase().includes('door'));

                  const isSelected = selectedRows.includes(idx);
                  const isActive = activeRowIndex === idx;
                  const state = mobileRow.state(line);
                  const showMore = mobileRow.showMore(line.id);
                  const mobileColumns = 8 + Number(showHsnColumn) + Number(saleConfig.show_discount_1);

                  const inputHeightClass =
                    tableFontSize === 'sm'
                      ? 'h-[28px] text-[11.5px]'
                      : tableFontSize === 'lg'
                      ? 'h-[38px] text-[13.5px]'
                      : 'h-[34px] text-[12.5px]';

                  return (
                    <tr
                      key={line.id || idx}
                      tabIndex={-1}
                      id={`item_${idx}`}
                      data-mobile-item-state={state}
                      data-mobile-item-more={showMore || undefined}
                      data-contrast-selected={isSelected || undefined}
                      className={`border-b align-top transition-colors ${
                        highContrastMode
                          ? isSelected
                            ? 'bg-yellow-200 border-2 border-black'
                            : isActive
                            ? 'bg-yellow-50 border-b border-black'
                            : 'border-b border-black hover:bg-zinc-100'
                          : isSelected
                          ? 'bg-purple-100/70 border-b border-[#9f73ce]'
                          : isActive
                          ? 'bg-[#f6f3f9]/70 border-b border-[#b5b5c3]'
                          : 'border-b border-[#b5b5c3] hover:bg-[#f6f3f9]/30'
                      }`}
                    >
                      {state === 'closed' && (
                        <MobileItemSummary
                          columns={mobileColumns}
                          name={line.itemName}
                          detail={`${quantityDisplay.quantity || '—'} ${quantityDisplay.uom} · ₹${Number(priceDisplay || 0).toFixed(2)}/${priceUnitSuffix || line.uom}`}
                          total={`₹${line.total.toFixed(2)}`}
                          onClick={() => mobileRow.open(line.id)}
                        />
                      )}
                      {/* Sr No., Row Checkbox & Delete */}
                      <td
                        data-sale-field="select"
                        data-mobile-item-option
                        className={`py-1.5 px-1.5 border text-center font-medium align-middle select-none ${
                          highContrastMode ? 'border-black text-black font-bold' : 'border-[#b5b5c3] text-[#181c32]'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleRowSelection(idx)}
                            className="w-3.5 h-3.5 cursor-pointer accent-[#4f158c]"
                          />
                          <span className="text-[11.5px] font-mono">{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() => removeLineItem(idx)}
                            disabled={lineItems.length === 1}
                            title="Delete this row"
                            className="shrink-0 rounded p-1 text-zinc-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-25"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>

                      {/* Item selector; the shared Add Item button is in the table heading. */}
                      <td
                        data-sale-field="item"
                        data-sale-label="Item"
                        className={`py-1.5 px-2 border align-middle ${
                          highContrastMode ? 'border-black' : 'border-[#b5b5c3]'
                        }`}
                      >
                        <div className="flex items-center">
                          <div className="min-w-0 flex-1">
                            <CatalogItemInput
                              id={`mobile-sale-item-${line.id}`}
                              label={`Item on line ${idx + 1}`}
                              catalog={items}
                              catalogOnly
                              value={line.itemName}
                              selectedId={line.itemId}
                              grid={{ row: idx, column: 'item' }}
                              nextFocusId={`sale-quantity-${line.id}`}
                              onFocus={() => handleFieldFocus(idx)}
                              onBlur={handleFieldBlur}
                              inputClassName={`${inputHeightClass} px-2 border-transparent hover:border-[#b5b5c3] focus:border-[#4f158c] rounded-[5px] text-[#181c32] ${highContrastMode ? 'border-zinc-800 font-bold focus:ring-2 focus:ring-black' : ''}`}
                              onCommit={(item) => {
                                if (!item) return;
                                mobileRow.open(line.id, showMore);
                                if (item.id !== line.itemId) handleItemSelect(idx, item.id);
                              }}
                            />
                          </div>
                        </div>

                      </td>

                      {/* HSN/SAC Code Column */}
                      {showHsnColumn && (
                        <td
                          data-sale-field="hsn"
                          data-mobile-item-option
                          data-sale-label="HSN / SAC"
                          className={`py-1.5 px-1 border align-middle text-center w-[85px] max-w-[85px] ${
                            highContrastMode ? 'border-black' : 'border-[#b5b5c3]'
                          }`}
                        >
                          <input
                            data-grid-cell="true"
                            data-grid-row={idx}
                            data-grid-col="hsn"
                            aria-label={`HSN/SAC on line ${idx + 1}`}
                            onFocus={() => handleFieldFocus(idx)}
                            onBlur={handleFieldBlur}
                            onKeyDown={(e) => handleCellKeyDown(e, idx, 'hsn')}
                            type="text"
                            value={line.hsnCode || ''}
                            onChange={(e) => updateLineField(idx, 'hsnCode', e.target.value)}
                            placeholder="HSN"
                            list="hsn-suggestions"
                            className={`w-full text-center font-mono font-bold text-[11.5px] border border-transparent hover:border-[#b5b5c3] focus:border-[#4f158c] rounded px-1 py-1 bg-white focus:outline-none ${
                              highContrastMode ? 'border-zinc-800 text-black' : ''
                            }`}
                            title="HSN / SAC Code"
                          />
                        </td>
                      )}

                      {/* Primary UOM Column (Shortform plain text, mostly PCS) */}
                      <td
                        data-sale-field="unit"
                        data-mobile-item-option
                        data-sale-label="Unit"
                        className={`py-1.5 px-2 border text-center align-middle font-semibold text-[12px] text-[#181c32] ${
                          highContrastMode ? 'border-black text-black font-bold' : 'border-[#b5b5c3]'
                        }`}
                      >
                        {managedQuantity ? (
                          <>
                            <select
                              aria-label={`Quantity unit on line ${idx + 1}`}
                              data-grid-cell="true"
                              data-grid-row={idx}
                              data-grid-col="quantityUom"
                              value={quantityDisplay.uom}
                              onChange={(event) => changeQuantityUom(idx, event.target.value)}
                              onKeyDown={(event) => handleCellKeyDown(event, idx, 'quantityUom')}
                              className={`hidden w-full ${inputHeightClass} rounded border border-zinc-300 bg-white px-1 font-semibold text-[#181c32] md:block`}
                            >
                              {quantityOptions.map(unit => <option key={unit} value={unit}>{unit}</option>)}
                            </select>
                            <span className="md:hidden">{quantityDisplay.uom}</span>
                          </>
                        ) : quantityDisplay.uom}
                      </td>

                      {/* Secondary Unit Column (Sec. UOM):
                          Clean single Size (in) input for Channels,
                          L x W dimension inputs for SQF (Doors/Plywood),
                          or plain shortform badge for other units. */}
                      <td
                        data-sale-field="dimensions"
                        data-mobile-item-option={hasSecondary && !isChannelItem && !isSqfSecondary || undefined}
                        data-mobile-item-hidden={!hasSecondary || undefined}
                        data-sale-label="Size / Secondary unit"
                        className={`py-1 px-1.5 border align-middle ${
                          highContrastMode ? 'border-black' : 'border-[#b5b5c3]'
                        }`}
                      >
                        {hasSecondary ? (
                          isChannelItem ? (
                            <div className="flex items-center justify-center gap-1 py-1 px-1.5 bg-[#f6f3f9] rounded-[6px] border border-[#9f73ce]/40">
                              <div className="flex flex-col items-center">
                                <span className="text-[8px] font-bold text-zinc-500 uppercase leading-none mb-0.5">
                                  Size (in)
                                </span>
                                <div className="flex items-center">
                                  <input
                                    data-grid-cell="true"
                                    data-grid-row={idx}
                                    data-grid-col="length"
                                    onFocus={() => handleFieldFocus(idx)}
                                    onBlur={(e) => {
                                      handleFieldBlur();
                                      handleMathInputCommit(idx, 'length', e.target.value);
                                    }}
                                    onKeyDown={(e) => handleCellKeyDown(e, idx, 'length')}
                                    type="text"
                                    inputMode="decimal"
                                    value={line.length || ''}
                                    onChange={(e) => updateLineField(idx, 'length', e.target.value)}
                                    title="Channel Size in inches (e.g. 16 or 10+6)"
                                    placeholder="16"
                                    className={`w-14 h-[26px] px-1 text-xs border rounded text-center font-bold bg-white focus:outline-none ${
                                      highContrastMode
                                        ? 'border-black text-black'
                                        : 'border-[#9f73ce] focus:ring-1 focus:ring-[#4f158c]'
                                    }`}
                                  />
                                  <span className="ml-1 text-[11px] font-bold text-[#4f158c]">″</span>
                                </div>
                              </div>
                            </div>
                          ) : isSqfSecondary ? (
                            <div className="flex items-center justify-center gap-1.5 py-1 px-1.5 bg-[#f6f3f9] rounded-[6px] border border-[#9f73ce]/40">
                              <div className="flex flex-col items-center">
                                <span className="text-[8px] font-bold text-zinc-500 uppercase leading-none mb-0.5">
                                  {isDoorItem ? 'L (in)' : 'L (ft)'}
                                </span>
                                <input
                                  data-grid-cell="true"
                                  data-grid-row={idx}
                                  data-grid-col="length"
                                  onFocus={() => handleFieldFocus(idx)}
                                  onBlur={(e) => {
                                    handleFieldBlur();
                                    handleMathInputCommit(idx, 'length', e.target.value);
                                  }}
                                  onKeyDown={(e) => handleCellKeyDown(e, idx, 'length')}
                                  type="text"
                                  inputMode="decimal"
                                  value={line.length || ''}
                                  onChange={(e) => updateLineField(idx, 'length', e.target.value)}
                                  title={isDoorItem ? 'Door Length in inches' : 'Length in feet'}
                                  placeholder={isDoorItem ? '80' : '8'}
                                  className={`w-12 h-[26px] px-1 text-xs border rounded text-center font-bold bg-white focus:outline-none ${
                                    highContrastMode
                                      ? 'border-black text-black'
                                      : 'border-[#9f73ce] focus:ring-1 focus:ring-[#4f158c]'
                                  }`}
                                />
                              </div>
                              <span className="text-[#4f158c] font-black text-xs pt-2">
                                {isDoorItem ? '″×' : '×'}
                              </span>
                              <div className="flex flex-col items-center">
                                <span className="text-[8px] font-bold text-zinc-500 uppercase leading-none mb-0.5">
                                  {isDoorItem ? 'W (in)' : 'W (ft)'}
                                </span>
                                <input
                                  data-grid-cell="true"
                                  data-grid-row={idx}
                                  data-grid-col="width"
                                  onFocus={() => handleFieldFocus(idx)}
                                  onBlur={(e) => {
                                    handleFieldBlur();
                                    handleMathInputCommit(idx, 'width', e.target.value);
                                  }}
                                  onKeyDown={(e) => handleCellKeyDown(e, idx, 'width')}
                                  type="text"
                                  inputMode="decimal"
                                  value={line.width || ''}
                                  onChange={(e) => updateLineField(idx, 'width', e.target.value)}
                                  title={isDoorItem ? 'Door Width in inches' : 'Width in feet'}
                                  placeholder={isDoorItem ? '32' : '4'}
                                  className={`w-12 h-[26px] px-1 text-xs border rounded text-center font-bold bg-white focus:outline-none ${
                                    highContrastMode
                                      ? 'border-black text-black'
                                      : 'border-[#9f73ce] focus:ring-1 focus:ring-[#4f158c]'
                                  }`}
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="text-center bg-[#f6f3f9] px-2 py-1.5 rounded border border-[#9f73ce]/50">
                              <span className="font-bold text-xs text-[#4f158c]">
                                {line.secondaryUom}
                              </span>
                            </div>
                          )
                        ) : null}
                      </td>

                      {/* Quantity (Primary Qty + Secondary Qty in shortform ONLY if secondary unit is given) */}
                      <td
                        data-sale-field="quantity"
                        data-sale-label={`Quantity (${quantityDisplay.uom})`}
                        className={`py-1.5 px-1.5 border align-middle ${
                          highContrastMode ? 'border-black' : 'border-[#b5b5c3]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1">
                        <input
                          data-grid-cell="true"
                          data-grid-row={idx}
                          data-grid-col="quantity"
                          id={`sale-quantity-${line.id}`}
                          aria-label={`Quantity on line ${idx + 1}`}
                          title={weightLine ? 'KG or GMS. Dot entries use kilograms: 1 .. = 1.5 KG; each dot adds 250 g.' : `Quantity in ${quantityDisplay.uom}`}
                          onFocus={(event) => focusNumericField(event, idx, 'quantity')}
                          onBlur={(e) => {
                            handleFieldBlur();
                            handleMathInputCommit(idx, 'quantity', e.target.value);
                          }}
                          onKeyDown={(e) => handleCellKeyDown(e, idx, 'quantity')}
                          type="text"
                          inputMode="decimal"
                          value={quantityInput === 0 ? '' : quantityInput}
                          onChange={(e) => updateLineField(idx, 'quantity', e.target.value)}
                          className={`min-w-0 w-full ${inputHeightClass} px-1 md:px-2 text-right font-semibold bg-white border rounded focus:outline-none ${
                            highContrastMode
                              ? 'border-zinc-800 text-black font-bold focus:ring-2 focus:ring-black'
                              : 'text-[#181c32] border-transparent focus:border-[#4f158c]'
                          }`}
                        />
                        {managedQuantity && (
                          <select
                            aria-label={`Quantity unit on line ${idx + 1}`}
                            value={quantityDisplay.uom}
                            onChange={(event) => changeQuantityUom(idx, event.target.value)}
                            className="h-9 w-14 shrink-0 rounded border border-zinc-300 bg-white px-0.5 text-xs font-semibold text-[#181c32] md:hidden"
                          >
                            {quantityOptions.map(unit => <option key={unit} value={unit}>{unit === 'GMS' ? 'g' : unit === 'KG' ? 'kg' : unit.toLowerCase()}</option>)}
                          </select>
                        )}
                        </div>
                        {managedQuantity ? (
                          <div className="text-[10px] text-right font-semibold text-zinc-600 pr-1 mt-0.5">
                            {getSalesQuantityEquivalent(line)}
                            {weightLine && <div className="font-normal text-zinc-500">1 dot = 250 g</div>}
                          </div>
                        ) : hasSecondary && (
                          <div data-mobile-item-option className="text-[10px] text-right font-bold text-[#4f158c] pr-1 mt-0.5">
                            {Number(line.totalSqft).toFixed(saleConfig.qtyDecimalPlaces ?? 2)} {line.secondaryUom}
                          </div>
                        )}
                      </td>

                      {/* Rate / Sec. UOM: Two boxes (Unit in one, Rate input in other) */}
                      <td
                        data-sale-field="secondary-rate"
                        data-mobile-item-option
                        data-mobile-item-hidden={!hasSecondary || undefined}
                        data-sale-label="Secondary rate"
                        className={`py-1.5 px-1.5 border align-middle ${
                          highContrastMode ? 'border-black' : 'border-[#b5b5c3]'
                        }`}
                      >
                        {hasSecondary ? (
                          <div
                            className={`flex items-center ${inputHeightClass} border rounded-[6px] overflow-hidden bg-white shadow-2xs ${
                              highContrastMode ? 'border-black' : 'border-[#9f73ce]'
                            }`}
                          >
                            <div className="px-2.5 h-full flex items-center justify-center bg-[#f6f3f9] text-[#4f158c] font-bold text-[11.5px] border-r border-[#9f73ce] shrink-0 select-none">
                              {line.secondaryUom}
                            </div>
                            <input
                              data-grid-cell="true"
                              data-grid-row={idx}
                              data-grid-col="ratePerSqft"
                              onFocus={(event) => focusNumericField(event, idx, 'ratePerSqft')}
                              onBlur={(e) => {
                                handleFieldBlur();
                                handleMathInputCommit(idx, 'ratePerSqft', e.target.value);
                              }}
                              onKeyDown={(e) => handleCellKeyDown(e, idx, 'ratePerSqft')}
                              type="text"
                              inputMode="decimal"
                              value={line.ratePerSqft || ''}
                              onChange={(e) => updateLineField(idx, 'ratePerSqft', e.target.value)}
                              className={`w-full h-full px-2 text-right font-bold text-[#4f158c] bg-white focus:outline-none ${
                                highContrastMode ? 'text-black' : ''
                              }`}
                            />
                          </div>
                        ) : null}
                      </td>

                      {/* Unit Price (Clean input, green Qty Price removed) */}
                      <td
                        data-sale-field="unit-price"
                        data-sale-label={priceUnitSuffix ? `Unit price / ${priceUnitSuffix}` : 'Unit price'}
                        className={`py-1.5 px-1.5 border align-middle ${
                          highContrastMode ? 'border-black' : 'border-[#b5b5c3]'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <input
                            data-grid-cell="true"
                            data-grid-row={idx}
                            data-grid-col="unitPrice"
                            aria-label={`Unit price on line ${idx + 1}`}
                            title={priceUnitSuffix ? `Price per ${priceUnitSuffix}` : undefined}
                            onFocus={(event) => focusNumericField(event, idx, 'unitPrice')}
                            onBlur={(e) => {
                              handleFieldBlur();
                              handleMathInputCommit(idx, 'unitPrice', e.target.value);
                            }}
                            onKeyDown={(e) => handleCellKeyDown(e, idx, 'unitPrice')}
                            type="text"
                            inputMode="decimal"
                            value={priceDisplay === 0 ? '' : priceDisplay}
                            onChange={(e) => updateLineField(idx, getSalesUnitPriceField(line), e.target.value)}
                            className={`min-w-0 w-full ${inputHeightClass} px-2 text-right font-semibold bg-white border rounded focus:outline-none ${
                              highContrastMode
                                ? 'border-zinc-800 text-black font-bold focus:ring-2 focus:ring-black'
                                : 'text-[#181c32] border-transparent focus:border-[#4f158c]'
                            }`}
                          />
                          {priceUnitSuffix && <span className="shrink-0 pr-1 text-[11px] font-semibold text-zinc-600">/ {priceUnitSuffix}</span>}
                        </div>
                      </td>

                      {/* Discount 1 (.sales-table_discount) */}
                      {saleConfig.show_discount_1 && (
                        <td
                          data-sale-field="discount"
                          data-mobile-item-option
                          data-sale-label="Discount"
                          className={`py-1.5 px-1.5 border align-middle ${
                            highContrastMode ? 'border-black' : 'border-[#b5b5c3]'
                          }`}
                        >
                          <div className="flex items-center">
                            <select
                              value={line.discountType === 'percentage' ? '%' : '₹'}
                              onChange={(e) =>
                                updateLineField(
                                  idx,
                                  'discountType',
                                  e.target.value === '%' ? 'percentage' : 'flat'
                                )
                              }
                              className={`px-1 text-xs border border-r-0 rounded-l bg-[#f6f3f9] text-[#181c32] font-semibold focus:outline-none cursor-pointer ${
                                tableFontSize === 'sm' ? 'h-[28px]' : tableFontSize === 'lg' ? 'h-[38px]' : 'h-[32px]'
                              } ${highContrastMode ? 'border-black text-black' : 'border-[#b5b5c3]'}`}
                            >
                              <option value="₹">₹</option>
                              <option value="%">%</option>
                            </select>
                            <input
                              data-grid-cell="true"
                              data-grid-row={idx}
                              data-grid-col="discountValue"
                              onFocus={() => handleFieldFocus(idx)}
                              onBlur={(e) => {
                                handleFieldBlur();
                                handleMathInputCommit(idx, 'discountValue', e.target.value);
                              }}
                              onKeyDown={(e) => handleCellKeyDown(e, idx, 'discountValue')}
                              type="text"
                              inputMode="decimal"
                              value={line.discountValue}
                              onChange={(e) =>
                                updateLineField(idx, 'discountValue', e.target.value)
                              }
                              className={`w-full ${inputHeightClass} px-1.5 border rounded-r text-right bg-white focus:outline-none focus:border-[#4f158c] ${
                                highContrastMode ? 'border-zinc-800 text-black font-bold' : 'border-[#b5b5c3] text-[#181c32]'
                              }`}
                            />
                          </div>
                        </td>
                      )}

                      {/* Total */}
                      <td
                        data-sale-field="total"
                        data-sale-label="Line total"
                        className={`py-1.5 px-2 border text-right align-middle ${
                          highContrastMode ? 'border-black' : 'border-[#b5b5c3]'
                        }`}
                      >
                        <input
                          type="number"
                          step="0.01"
                          readOnly
                          value={line.total.toFixed(2)}
                          className={`w-full h-[30px] text-right font-bold text-[#181c32] bg-transparent focus:outline-none ${
                            highContrastMode ? 'text-black font-black' : ''
                          }`}
                        />
                        {hasSecondary && (
                          <div data-mobile-item-option className="text-[9.5px] text-zinc-500">
                            ₹{Number(line.ratePerSqft || 0).toFixed(2)}/{line.secondaryUom}
                          </div>
                        )}
                      </td>

                      {state === 'open' && (
                        <MobileItemActions
                          columns={mobileColumns}
                          more={showMore}
                          onMore={() => mobileRow.toggleMore(line.id)}
                          onNext={openNextSaleItem}
                          canAdvance={Boolean(line.itemName.trim()) && Number(line.quantity) > 0}
                        />
                      )}
                    </tr>
                  );
                })}

                {/* SECOND ROW IN TBODY: Next Sr No., "Line Item +" Button, "Total", Total Quantity & Total Amount */}
                <tr
                  data-mobile-item-hidden={!showMobileAddItem || undefined}
                  className="sale-line-footer bg-white border-b border-[#b5b5c3]"
                >
                  <td className="py-2.5 px-2 border border-[#b5b5c3] text-center font-medium text-[#181c32]">
                    {lineItems.length + 1}
                  </td>
                  <td data-sale-field="add-item" className="py-2.5 px-3 border border-[#b5b5c3]">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={addLineItem}
                        className="hidden items-center gap-1.5 px-3.5 py-1.5 bg-[#4f158c] hover:bg-[#f76600] text-white font-semibold text-xs rounded-[6px] transition-colors shadow-2xs cursor-pointer md:inline-flex"
                      >
                        <span>Line Item</span>
                        <Plus size={14} strokeWidth={2.5} />
                      </button>
                      {showMobileAddItem && (
                        <button
                          type="button"
                          onClick={openNextSaleItem}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#420f48] px-3 text-xs font-semibold text-white md:hidden"
                        >
                          <Plus size={14} aria-hidden="true" />
                          Add Item
                        </button>
                      )}
                    </div>
                  </td>
                  {showHsnColumn && (
                    <td className="py-2.5 px-2 border border-[#b5b5c3]"></td>
                  )}
                  <td className="py-2.5 px-2 border border-[#b5b5c3] text-right font-semibold text-[#181c32]">
                    Total
                  </td>
                  <td className="py-2.5 px-2 border border-[#b5b5c3] text-right font-bold text-[#4f158c] text-xs">
                    {hasAnySecondary ? totalSecondarySum.toFixed(2) : ''}
                  </td>
                  <td className="py-2.5 px-2 border border-[#b5b5c3] text-right font-bold text-[15px] text-[#181c32]">
                    {totalQuantity.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-2 border border-[#b5b5c3]"></td>
                  <td className="py-2.5 px-2 border border-[#b5b5c3]"></td>
                  {saleConfig.show_discount_1 && (
                    <td className="py-2.5 px-2 border border-[#b5b5c3]"></td>
                  )}
                  <td className="py-2.5 px-2.5 border border-[#b5b5c3] text-right font-bold text-[15px] text-[#181c32] whitespace-nowrap">
                    ₹ {itemsTaxableValue.toFixed(2)}
                  </td>
                </tr>
              </tbody>
            </table>
            <datalist id="hsn-suggestions">
              {COMMON_HSN_CODES.map((h) => (
                <option key={h.code} value={h.code}>
                  {h.code} - {h.category}
                </option>
              ))}
            </datalist>
          </div>
        </div>

        <section aria-label="Sales totals and payment" className="sale-settlement space-y-5 rounded-lg border border-zinc-200/70 bg-white p-4 shadow-xs sm:p-5">
          {(saleConfig.show_upload_document || saleConfig.show_bank_details || saleConfig.show_terms_and_conditions || saleConfig.show_notes) && (
            <div className="grid min-w-0 grid-cols-1 gap-4 border-b border-zinc-200 pb-5 sm:grid-cols-2">
              {saleConfig.show_upload_document && (
                <div className="min-w-0">
                  <label
                    title="Maximum file size is 2 MB."
                    className="block min-w-0 cursor-pointer"
                  >
                    <span className="mb-1.5 block text-xs font-semibold text-zinc-700">
                      Upload Document
                    </span>
                    <span className="flex min-h-10 items-center justify-between gap-3 rounded-md border border-zinc-400 bg-white px-3">
                      <span className="min-w-0 truncate text-xs text-zinc-500">
                        {uploadedFile || 'Choose file (Max 2 MB)'}
                      </span>
                      <span className="shrink-0 rounded bg-[#4f158c] px-3 py-1 text-xs font-medium text-white">Browse</span>
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpg, image/jpeg, image/png, application/pdf, .xlsx, .docx"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setUploadedFile(e.target.files[0].name);
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              {saleConfig.show_bank_details && (
                <div className="min-w-0">
                  <label htmlFor="sale-payment-bank" className="mb-1.5 block text-xs font-semibold text-zinc-700">Bank account</label>
                  <div className="flex min-w-0 items-center h-10">
                    <select
                      id="sale-payment-bank"
                      value={selectedBank}
                      onChange={(e) => setSelectedBank(e.target.value)}
                      className="min-w-0 flex-1 h-10 px-3 text-[13px] border border-zinc-400 rounded-l-md bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                    >
                      <option value="">Select Bank</option>
                      {bankLedgers.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowAddBankModal(true)}
                      title="Add Bank Account"
                      className="flex size-10 shrink-0 items-center justify-center rounded-r-md border border-l-0 border-zinc-400 bg-white text-[#181c32] transition-colors hover:bg-[#f6f3f9]"
                    >
                      <Plus size={15} strokeWidth={2.5} />
                    </button>
                  </div>
                </div>
              )}

              {saleConfig.show_terms_and_conditions && (
                <div className="min-w-0">
                  <label className="text-xs font-semibold text-[#4f158c] block mb-1">
                    Terms &amp; Conditions
                  </label>
                  <textarea
                    rows={2}
                    value={termsText}
                    onChange={(e) => setTermsText(e.target.value)}
                    placeholder="Enter terms & conditions..."
                    className="w-full p-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                  />
                </div>
              )}

              {saleConfig.show_notes && (
                <div className="min-w-0">
                  <label className="text-xs font-semibold text-[#4f158c] block mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={notesText}
                    onChange={(e) => setNotesText(e.target.value)}
                    placeholder="Customer notes..."
                    className="w-full p-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                  />
                </div>
              )}
            </div>
          )}
          <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
            <div data-settlement-column="adjustments" className="min-w-0 space-y-4">
              <div className="rounded-lg border border-zinc-200 p-4">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h5 className="text-sm font-semibold text-[#181c32]">Additional Charges</h5>
                  <button type="button" onClick={addAdditionalChargeRow} title="Add Additional Charge Row" className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-[#4f158c] hover:bg-purple-50">
                    <Plus size={14} aria-hidden="true" /> Add
                  </button>
                </div>
                <div className="space-y-3">
                  {additionalCharges.map((chg, cIdx) => (
                    <div key={cIdx} className="space-y-2 border-t border-zinc-200 pt-3 first:border-0 first:pt-0">
                      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(7rem,0.75fr)] items-end gap-3">
                        <div className="min-w-0">
                          <label htmlFor={`sale-charge-ledger-${cIdx}`} className="mb-1.5 block text-xs font-medium text-zinc-600">Ledger</label>
                          <div className="flex min-w-0 items-center">
                            <select
                              id={`sale-charge-ledger-${cIdx}`}
                              aria-label={`Additional charge ledger ${cIdx + 1}`}
                              value={chg.ledgerId}
                              onChange={(e) => updateAdditionalCharge(cIdx, 'ledgerId', e.target.value)}
                              className="h-10 min-w-0 flex-1 rounded-l-md border border-zinc-400 bg-white px-2 text-xs text-[#181c32] focus:border-[#4f158c] focus:outline-none"
                            >
                              <option value="">Select ledger</option>
                              <option value="Freight & Forwarding">Freight &amp; Forwarding</option>
                              <option value="Loading & Unloading">Loading &amp; Unloading</option>
                              <option value="Packing Charges">Packing Charges</option>
                              <option value="Transport Charges">Transport Charges</option>
                              {allLedgers.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                            </select>
                            <button type="button" onClick={() => setShowAddLedgerModal(true)} aria-label="Create ledger for additional charge" className="flex h-10 w-8 shrink-0 items-center justify-center rounded-r-md border border-l-0 border-zinc-400 bg-white text-[#181c32] hover:bg-zinc-50">
                              <Plus size={14} />
                            </button>
                          </div>
                        </div>
                        <div className="min-w-0">
                          <label htmlFor={`sale-charge-amount-${cIdx}`} className="mb-1.5 block text-xs font-medium text-zinc-600">Amount</label>
                          <div className="flex h-10 min-w-0 overflow-hidden rounded-md border border-zinc-400 bg-white focus-within:border-[#4f158c]">
                            <select
                              aria-label={`Additional charge type ${cIdx + 1}`}
                              value={chg.type === 'percentage' ? '%' : '₹'}
                              onChange={(e) => updateAdditionalCharge(cIdx, 'type', e.target.value === '%' ? 'percentage' : 'flat')}
                              className="h-full w-12 shrink-0 border-r border-zinc-300 bg-zinc-50 px-1 text-xs font-semibold text-[#181c32] focus:outline-none"
                            >
                              <option value="₹">₹</option>
                              <option value="%">%</option>
                            </select>
                            <input
                              id={`sale-charge-amount-${cIdx}`}
                              aria-label={`Additional charge amount ${cIdx + 1}`}
                              type="number" step="0.01" value={chg.value || ''}
                              onChange={(e) => updateAdditionalCharge(cIdx, 'value', parseFloat(e.target.value) || 0)}
                              placeholder="0.00"
                              className="h-full min-w-0 w-full px-2 text-right text-[13px] text-[#181c32] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex min-h-7 items-center justify-between gap-3 text-xs">
                        <span className="text-zinc-500">Applied amount</span>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums text-[#181c32]">₹ {chg.amount.toFixed(2)}</span>
                          {additionalCharges.length > 1 && (
                            <button type="button" onClick={() => removeAdditionalCharge(cIdx)} aria-label={`Remove additional charge ${cIdx + 1}`} className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 p-4">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h5 className="text-sm font-semibold text-[#181c32]">Add / Less</h5>
                  <button type="button" onClick={addAddLessChargeRow} title="Add / Less Row" className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-[#4f158c] hover:bg-purple-50">
                    <Plus size={14} aria-hidden="true" /> Add
                  </button>
                </div>
                <div className="space-y-4">
                  {addLessCharges.map((al, alIdx) => (
                    <div key={alIdx} className="space-y-3 border-t border-zinc-200 pt-4 first:border-0 first:pt-0">
                      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(7rem,0.75fr)] items-end gap-3">
                        <div className="min-w-0">
                          <label htmlFor={`sale-adjustment-ledger-${alIdx}`} className="mb-1.5 block text-xs font-medium text-zinc-600">Ledger</label>
                          <div className="flex min-w-0 items-center">
                            <select
                              id={`sale-adjustment-ledger-${alIdx}`}
                              aria-label={`Adjustment ledger ${alIdx + 1}`}
                              value={al.ledgerId}
                              onChange={(e) => updateAddLessCharge(alIdx, 'ledgerId', e.target.value)}
                              className="h-10 min-w-0 flex-1 rounded-l-md border border-zinc-400 bg-white px-2 text-xs text-[#181c32] focus:border-[#4f158c] focus:outline-none"
                            >
                              <option value="">Select ledger</option>
                              <option value="Discount Allowed">Discount Allowed</option>
                              <option value="Cash Discount">Cash Discount</option>
                              <option value="Other Charges">Other Charges</option>
                              {allLedgers.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                            </select>
                            <button type="button" onClick={() => setShowAddLedgerModal(true)} aria-label="Create ledger for adjustment" className="flex h-10 w-8 shrink-0 items-center justify-center rounded-r-md border border-l-0 border-zinc-400 bg-white text-[#181c32] hover:bg-zinc-50"><Plus size={14} /></button>
                          </div>
                        </div>
                        <div className="min-w-0">
                          <label htmlFor={`sale-adjustment-amount-${alIdx}`} className="mb-1.5 block text-xs font-medium text-zinc-600">Amount</label>
                          <div className="flex h-10 min-w-0 overflow-hidden rounded-md border border-zinc-400 bg-white focus-within:border-[#4f158c]">
                            <select
                              aria-label={`Adjustment type ${alIdx + 1}`}
                              value={al.type === 'percentage' ? '%' : '₹'}
                              onChange={(e) => updateAddLessCharge(alIdx, 'type', e.target.value === '%' ? 'percentage' : 'flat')}
                              className="h-full w-12 shrink-0 border-r border-zinc-300 bg-zinc-50 px-1 text-xs font-semibold text-[#181c32] focus:outline-none"
                            >
                              <option value="₹">₹</option>
                              <option value="%">%</option>
                            </select>
                            <input
                              id={`sale-adjustment-amount-${alIdx}`}
                              aria-label={`Adjustment amount ${alIdx + 1}`}
                              type="number" step="0.01" value={al.value || ''}
                              onChange={(e) => updateAddLessCharge(alIdx, 'value', parseFloat(e.target.value) || 0)}
                              placeholder="0.00"
                              className="h-full min-w-0 w-full px-2 text-right text-[13px] text-[#181c32] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <label className="flex min-h-8 cursor-pointer items-center gap-2 text-xs text-zinc-700">
                          <input type="checkbox" checked={al.includeInAssessable} onChange={(e) => updateAddLessCharge(alIdx, 'includeInAssessable', e.target.checked)} className="size-4 shrink-0 rounded accent-[#4f158c]" />
                          Include in Assessable Value
                        </label>
                        <label className="flex min-h-8 cursor-pointer items-center gap-2 text-xs text-zinc-700">
                          <input type="checkbox" title="Affect GSTR-1 Report" checked={al.affectGstr1} onChange={(e) => updateAddLessCharge(alIdx, 'affectGstr1', e.target.checked)} className="size-4 shrink-0 rounded accent-[#4f158c]" />
                          <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center [&>svg]:size-4"><GstrReportIconSvg /></span>
                          Include in GSTR-1
                        </label>
                        {addLessCharges.length > 1 && (
                          <button type="button" onClick={() => removeAddLessCharge(alIdx)} aria-label={`Remove adjustment ${alIdx + 1}`} className="ml-auto rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div data-settlement-column="summary" className="min-w-0 space-y-4">
              <div className="space-y-4 rounded-lg border border-zinc-200 p-4">
                <h5 className="text-sm font-semibold text-[#181c32]">Invoice summary</h5>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-zinc-600">Taxable Value</span>
                  <span className="font-semibold tabular-nums text-[#181c32]">₹ {taxableValue.toFixed(2)}</span>
                </div>

                <div className="space-y-3 rounded-md bg-[#f8f6fb] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <label htmlFor="sale-summary-gst" className="text-xs font-semibold text-[#181c32]">GST Rate (%)</label>
                      <div className="flex h-9 w-20 min-w-0 overflow-hidden rounded-md border border-zinc-400 bg-white focus-within:border-[#4f158c]">
                        <input
                          id="sale-summary-gst" type="number" step="any" min="0"
                          value={globalGstRate === 0 ? '' : globalGstRate}
                          onChange={(e) => handleGlobalGstChange(parseFloat(e.target.value) || 0)}
                          placeholder="0"
                          className="h-full min-w-0 w-full px-2 text-right text-[13px] font-semibold tabular-nums text-[#181c32] focus:outline-none"
                        />
                        <span className="flex h-full shrink-0 items-center border-l border-zinc-300 bg-zinc-50 px-2 text-xs text-zinc-600">%</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {[0, 5, 12, 18, 28].map((rate) => (
                        <button
                          key={rate} type="button" onClick={() => handleGlobalGstChange(rate)}
                          className={`min-h-8 rounded border px-2 text-[11px] font-semibold transition-colors ${globalGstRate === rate ? 'border-[#4f158c] bg-[#4f158c] text-white' : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'}`}
                        >
                          {rate}%
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-2">
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] tabular-nums text-zinc-600">
                      <span>CGST {(globalGstRate / 2).toFixed(1)}%: ₹{(gstValue / 2).toFixed(2)}</span>
                      <span>SGST {(globalGstRate / 2).toFixed(1)}%: ₹{(gstValue / 2).toFixed(2)}</span>
                    </div>
                    <span className="ml-auto text-sm font-semibold tabular-nums text-[#4f158c]">₹ {gstValue.toFixed(2)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-3">
                  <label htmlFor="sale-round-off" className="text-sm text-zinc-600">Round off Amount</label>
                  <input
                    id="sale-round-off" type="number" step="0.01" value={roundOff}
                    onChange={(e) => setRoundOff(parseFloat(e.target.value) || 0)}
                    className="h-10 min-w-0 w-full rounded-md border border-zinc-400 bg-white px-3 text-right text-[13px] tabular-nums text-[#181c32] focus:border-[#4f158c] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-zinc-200 pt-4">
                  <h5 className="text-sm font-semibold text-[#181c32]">Grand Total (₹)</h5>
                  <span className="text-xl font-bold tabular-nums text-[#4f158c]">₹ {grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              </div>

              {/* 6. Payment & Settlement Details (Paid, Partially Paid, Unpaid with Modes, UPI ID, Txn ID) */}
              <div className="space-y-4 rounded-lg border border-zinc-200 bg-white p-4">
                <div className="border-b border-zinc-200 pb-3">
                  <span className="text-sm font-semibold text-[#181c32]">
                    Payment &amp; Settlement Details
                  </span>
                </div>

                {/* Status selector buttons */}
                {recordedPayments.length > 0 ? (
                  <div className="space-y-2 text-xs text-zinc-700">
                    <p className="font-semibold">Recorded payments</p>
                    {recordedPayments.map((payment, index) => (
                      <div key={payment.id || index} className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                        <span>{payment.date.split('-').reverse().join('-')} · {payment.mode}</span>
                        <span>₹{payment.amount.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                <div>
                  <label className="text-xs font-semibold text-zinc-600 block mb-1.5">
                    {additionalPayments.length > 0 ? 'Payment status before new payments' : 'Payment Status'}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentStatus('Unpaid');
                        setPaidAmount(0);
                      }}
                      className={`min-h-10 py-2 px-2 text-xs font-semibold rounded-[6px] border transition-colors cursor-pointer text-center ${
                        paymentStatus === 'Unpaid'
                          ? 'bg-rose-50 border-rose-500 text-rose-700 shadow-xs ring-1 ring-rose-400'
                          : 'bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50'
                      }`}
                    >
                      Unpaid
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentStatus('Partially Paid');
                        if (paidAmount >= grandTotal) setPaidAmount(0);
                      }}
                      className={`min-h-10 py-2 px-2 text-xs font-semibold rounded-[6px] border transition-colors cursor-pointer text-center ${
                        paymentStatus === 'Partially Paid'
                          ? 'bg-amber-50 border-amber-500 text-amber-700 shadow-xs ring-1 ring-amber-400'
                          : 'bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50'
                      }`}
                    >
                      Partial
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentStatus('Paid');
                        setPaidAmount(grandTotal);
                      }}
                      className={`min-h-10 py-2 px-2 text-xs font-semibold rounded-[6px] border transition-colors cursor-pointer text-center ${
                        paymentStatus === 'Paid'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-700 shadow-xs ring-1 ring-emerald-400'
                          : 'bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50'
                      }`}
                    >
                      Paid (Full)
                    </button>
                  </div>
                </div>
                )}

                {/* When Paid or Partially Paid: show payment modes and inputs */}
                {paymentStatus !== 'Unpaid' && recordedPayments.length === 0 && (
                  <div className="pt-2 space-y-3 bg-[#fbf9fc] p-3 rounded-[6px] border border-zinc-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-semibold text-zinc-700 block mb-1">
                          Payment Mode
                        </label>
                        <select
                          value={paymentMode}
                          onChange={(e) => {
                            const newMode = e.target.value as any;
                            setPaymentMode(newMode);
                            if (newMode === 'Cash') {
                              setIncludeBankDetails(false);
                            }
                          }}
                          className="w-full h-[38px] px-3 text-xs border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                        >
                          <option value="UPI">UPI (Google Pay, PhonePe, Paytm)</option>
                          <option value="Cash">Cash</option>
                          <option value="Bank Transfer">Bank Transfer (NEFT/RTGS/IMPS)</option>
                          <option value="Cheque">Cheque</option>
                          <option value="Card">Debit / Credit Card</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-zinc-700 block mb-1">
                          {paymentStatus === 'Paid' ? 'Paid Amount (₹)' : 'Received / Paid Amount (₹)'}
                        </label>
                        {paymentStatus === 'Paid' ? (
                          <div className="h-[38px] px-3 flex items-center justify-end font-bold text-sm bg-zinc-100 border border-zinc-300 rounded-[6px] text-emerald-700 font-mono">
                            ₹ {grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </div>
                        ) : (
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={paidAmount || ''}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              setPaidAmount(val);
                            }}
                            placeholder="0.00"
                            className="w-full h-[38px] px-3 text-right text-xs font-bold border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                          />
                        )}
                      </div>
                    </div>

                    {paymentStatus === 'Partially Paid' && (
                      <label className="block text-xs font-semibold text-zinc-700">
                        Payment date
                        <input
                          type="date"
                          value={paymentDate}
                          onChange={(e) => setPaymentDate(e.target.value)}
                          required
                          className="mt-1 block h-[38px] w-full max-w-xs rounded-md border border-zinc-400 bg-white px-3 font-normal"
                        />
                      </label>
                    )}

                    {/* Breakdown of Paid vs Balance Due */}
                    {additionalPayments.length === 0 && <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs py-1 border-t border-zinc-200 pt-2">
                      <span className="text-zinc-600">
                        Paid: <strong className="text-emerald-700 font-mono">₹ {effectivePaidAmount.toFixed(2)}</strong>
                      </span>
                      <span className="text-zinc-600">
                        Balance Due:{' '}
                        <strong className={effectiveDueAmount > 0 ? 'text-rose-600 font-mono' : 'text-emerald-700 font-mono'}>
                          ₹ {effectiveDueAmount.toFixed(2)}
                        </strong>
                      </span>
                    </div>}

                    {/* Conditional UPI ID & Txn ID */}
                    {paymentMode === 'UPI' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-zinc-200">
                        <div>
                          <label className="text-xs font-semibold text-zinc-700 block mb-1">
                            Customer UPI ID / VPA
                          </label>
                          <input
                            type="text"
                            value={upiId}
                            onChange={(e) => setUpiId(e.target.value)}
                            placeholder="e.g. customer@okhdfcbank"
                            className="w-full h-[36px] px-3 text-xs border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-zinc-700 block mb-1">
                            UPI Transaction ID / UTR
                          </label>
                          <input
                            type="text"
                            value={transactionId}
                            onChange={(e) => setTransactionId(e.target.value)}
                            placeholder="e.g. 524189371029"
                            className="w-full h-[36px] px-3 text-xs border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                          />
                        </div>
                      </div>
                    )}

                    {/* Conditional Cheque / Bank Ref */}
                    {(paymentMode === 'Bank Transfer' || paymentMode === 'Cheque') && (
                      <div className="pt-1 border-t border-zinc-200">
                        <label className="text-xs font-semibold text-zinc-700 block mb-1">
                          {paymentMode === 'Cheque' ? 'Cheque No. & Date' : 'Bank UTR / Reference No.'}
                        </label>
                        <input
                          type="text"
                          value={transactionId}
                          onChange={(e) => setTransactionId(e.target.value)}
                          placeholder={paymentMode === 'Cheque' ? 'e.g. CHQ-492019' : 'e.g. UTR-092818472910'}
                          className="w-full h-[36px] px-3 text-xs border border-[#6f6f6f] rounded-[6px] bg-white text-[#181c32] focus:outline-none focus:border-[#4f158c]"
                        />
                      </div>
                    )}
                  </div>
                )}

                {(additionalPayments.length > 0 || effectiveDueAmount > 0) && (
                  <div className="space-y-3 border-t border-zinc-200 pt-3">
                    {additionalPayments.map((payment, index) => (
                      <fieldset key={payment.id} disabled={saving} className="grid min-w-0 grid-cols-1 gap-3 rounded-md border border-zinc-200 p-3 text-xs sm:grid-cols-2">
                        <legend className="px-1 font-semibold">New payment {index + 1}</legend>
                        <label className="block font-semibold">
                          Payment date
                          <input type="date" required value={payment.date} onChange={(e) => updateAdditionalPayment(payment.id, { date: e.target.value })} className="mt-1 block min-h-10 min-w-0 w-full rounded border border-zinc-400 px-2 py-1.5 font-normal" />
                        </label>
                        <label className="block font-semibold">
                          Amount (₹)
                          <input type="number" min="0.01" step="0.01" required value={payment.amount || ''} onChange={(e) => updateAdditionalPayment(payment.id, { amount: Number(e.target.value) || 0 })} className="mt-1 block min-h-10 min-w-0 w-full rounded border border-zinc-400 px-2 py-1.5 font-normal" />
                        </label>
                        <label className="block font-semibold">
                          Payment mode
                          <select value={payment.mode} onChange={(e) => updateAdditionalPayment(payment.id, { mode: e.target.value })} className="mt-1 block min-h-10 min-w-0 w-full rounded border border-zinc-400 bg-white px-2 py-1.5 font-normal">
                            {paymentModes.map((mode) => <option key={mode}>{mode}</option>)}
                          </select>
                        </label>
                        <label className="block font-semibold">
                          Reference (optional)
                          <input value={payment.reference || ''} onChange={(e) => updateAdditionalPayment(payment.id, { reference: e.target.value })} className="mt-1 block min-h-10 min-w-0 w-full rounded border border-zinc-400 px-2 py-1.5 font-normal" />
                        </label>
                        <button type="button" onClick={() => setAdditionalPayments((payments) => payments.filter((entry) => entry.id !== payment.id))} className="justify-self-start text-xs font-semibold text-rose-700 underline">
                          Remove new payment {index + 1}
                        </button>
                      </fieldset>
                    ))}
                    {effectiveDueAmount > 0 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setAdditionalPayments((payments) => [...payments, { id: crypto.randomUUID(), date: todayPaymentDate(), amount: 0, mode: 'Cash' }])}
                        className="inline-flex min-h-9 items-center gap-2 rounded-md bg-[#4f158c] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#3b1069] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4f158c] disabled:opacity-50"
                      >
                        <Plus size={15} aria-hidden="true" />
                        {basePaidAmount > 0 || additionalPayments.length > 0 ? 'Add another payment' : 'Add payment'}
                      </button>
                    )}
                  </div>
                )}
                {(recordedPayments.length > 0 || additionalPayments.length > 0) && (
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-2 text-xs font-semibold tabular-nums">
                    <span>{effectivePaymentStatus === 'Partially Paid' ? 'Partial' : effectivePaymentStatus} · Paid ₹{effectivePaidAmount.toFixed(2)}</span>
                    <span>Balance due ₹{effectiveDueAmount.toFixed(2)}</span>
                  </div>
                )}

                {/* Print Options: Bank / UPI Details Checkbox */}
                <div className="border-t border-zinc-200 pt-3">
                  <label className="flex items-start gap-2 text-xs font-semibold text-zinc-800 cursor-pointer select-none hover:text-[#4f158c]">
                    <input
                      type="checkbox"
                      checked={includeBankDetails}
                      onChange={(e) => setIncludeBankDetails(e.target.checked)}
                      className="mt-0.5 size-4 shrink-0 accent-[#4f158c] rounded cursor-pointer"
                    />
                    <span>Print Bank / UPI Details on Bill</span>
                  </label>
                  <p className="mt-1 pl-6 text-[11px] leading-relaxed text-zinc-500">
                    Unchecked for cash-only sales. Automatically unchecks if GST Rate is 0%.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* =====================================================================
          STICKY BOTTOM BAR (.fixed-bottom-section)
      ===================================================================== */}
      <div className="sale-editor-actions fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-zinc-200/90 shadow-[0_-4px_25px_0_rgba(0,0,0,0.18)] rounded-t-[10px] pt-2 sm:pt-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] px-3 sm:px-6 print:hidden">
        <div className="max-w-[1600px] mx-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3">
          {/* Top Row on mobile: Primary actions */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(false, false)}
              title="Shortcut Key: Ctrl + S"
              className="flex-1 sm:flex-initial px-3 sm:px-5 py-2 bg-[#4f158c] hover:bg-[#f76600] text-white font-medium text-[11.5px] sm:text-[12.5px] rounded-[6px] transition-colors disabled:opacity-50 cursor-pointer text-center whitespace-nowrap"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(true, false)}
              title="Shortcut Key: Ctrl + A"
              className="flex-1 sm:flex-initial px-3 sm:px-5 py-2 bg-[#4f158c] hover:bg-[#f76600] text-white font-medium text-[11.5px] sm:text-[12.5px] rounded-[6px] transition-colors disabled:opacity-50 cursor-pointer text-center whitespace-nowrap"
            >
              Save &amp; New
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(false, true)}
              title="Shortcut Key: Ctrl + P"
              className="flex-1 sm:flex-initial px-3 sm:px-5 py-2 bg-[#4f158c] hover:bg-[#f76600] text-white font-medium text-[11.5px] sm:text-[12.5px] rounded-[6px] transition-colors disabled:opacity-50 cursor-pointer text-center whitespace-nowrap"
            >
              Save &amp; Print
            </button>
          </div>

          {/* Bottom Row on mobile: Secondary / preview / navigation actions */}
          <div className="grid grid-cols-4 sm:flex items-center gap-1.5 sm:gap-3 w-full sm:w-auto">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                showNotification(saveCurrentDraft() ? 'Sale draft saved successfully.' : 'Could not save the draft on this device.');
              }}
              title="Save draft of current sale (Shortcut Key: Ctrl + D)"
              className="flex-1 sm:flex-initial px-2.5 sm:px-4 py-1.5 sm:py-2 border border-[#4f158c] text-[#4f158c] hover:bg-[#f6f3f9] font-semibold text-[11px] sm:text-[12.5px] rounded-[6px] transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Bookmark size={13} className="hidden shrink-0 sm:block" />
              <span className="sm:hidden">Draft</span><span className="hidden sm:inline">Save Draft</span>
            </button>

            <button
              type="button"
              onClick={handleOpenBillPreview}
              className="flex-1 sm:flex-initial px-2.5 sm:px-4 py-1.5 sm:py-2 border border-[#4f158c] text-[#4f158c] hover:bg-[#f6f3f9] font-semibold text-[11px] sm:text-[12.5px] rounded-[6px] transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <FileText size={13} className="hidden shrink-0 sm:block" />
              <span className="sm:hidden">Bill</span><span className="hidden sm:inline">Preview Bill</span>
            </button>

            <button
              type="button"
              onClick={handleOpenChallanPreview}
              className="flex-1 sm:flex-initial px-2.5 sm:px-4 py-1.5 sm:py-2 border border-[#0d9488] text-[#0d9488] hover:bg-teal-50 font-semibold text-[11px] sm:text-[12.5px] rounded-[6px] transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              title="Preview and print Delivery Challan for client dispatch"
            >
              <Truck size={13} className="hidden shrink-0 sm:block" />
              <span className="sm:hidden">Challan</span><span className="hidden sm:inline">Preview Challan</span>
            </button>

            <Link
              href="/company/sales"
              className="px-3 sm:px-5 py-1.5 sm:py-2 bg-[#a2a3a5] hover:bg-[#868787] text-white font-medium text-[11px] sm:text-[12.5px] rounded-[6px] shadow transition-colors text-center whitespace-nowrap"
            >
              Back
            </Link>
          </div>
        </div>
      </div>

      {/* =====================================================================
          MODALS
      ===================================================================== */}

      {/* MODAL 1: Quick Add Party */}
      {showAddPartyModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] shadow-xl border border-zinc-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <h3 className="font-bold text-sm text-[#4f158c]">Add New Party / Customer</h3>
              <button
                type="button"
                onClick={() => setShowAddPartyModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Party / Customer Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newPartyName}
                  onChange={(e) => setNewPartyName(formatPartyName(e.target.value))}
                  placeholder="e.g. Apex Hardware & Timber"
                  className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Phone / WhatsApp Number
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-2.5 text-xs text-zinc-500 font-bold border-r border-zinc-300 pr-2 select-none">
                    🇮🇳 +91
                  </div>
                  <input
                    type="tel"
                    value={newPartyPhone}
                    onChange={(e) => setNewPartyPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full pl-18 pr-3 py-2 text-xs font-mono border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">GSTIN</label>
                <input
                  type="text"
                  value={newPartyGstin}
                  onChange={(e) => setNewPartyGstin(e.target.value)}
                  placeholder="e.g. 24AAAAA0000A1Z5"
                  className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Billing Address
                </label>
                <textarea
                  rows={2}
                  value={newPartyAddress}
                  onChange={(e) => setNewPartyAddress(e.target.value)}
                  placeholder="Enter full billing address"
                  className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddPartyModal(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-[6px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingParty || !newPartyName.trim()}
                onClick={handleCreateParty}
                className="px-4 py-1.5 text-xs bg-[#4f158c] hover:bg-[#f76600] text-white rounded-[6px] font-semibold disabled:opacity-50"
              >
                {savingParty ? 'Saving...' : 'Save Party'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1b: Edit Party / Customer Details */}
      {showEditPartyModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] shadow-xl border border-zinc-200 w-full max-w-md p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <div className="flex items-center gap-2">
                <Edit size={16} className="text-[#4f158c]" />
                <h3 className="font-bold text-sm text-[#4f158c]">Edit Party / Customer Details</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditPartyModal(false)}
                className="text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Party / Customer Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={editPartyName}
                  onChange={(e) => setEditPartyName(formatPartyName(e.target.value))}
                  placeholder="Party Name"
                  className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Phone / WhatsApp Number
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-2.5 text-xs text-zinc-500 font-bold border-r border-zinc-300 pr-2 select-none">
                    🇮🇳 +91
                  </div>
                  <input
                    type="tel"
                    value={editPartyPhone}
                    onChange={(e) => setEditPartyPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full pl-18 pr-3 py-2 text-xs font-mono border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">GSTIN</label>
                <input
                  type="text"
                  value={editPartyGstin}
                  onChange={(e) => setEditPartyGstin(e.target.value)}
                  placeholder="e.g. 24AAAAA0000A1Z5"
                  className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Billing Address
                </label>
                <textarea
                  rows={2}
                  value={editPartyAddress}
                  onChange={(e) => setEditPartyAddress(e.target.value)}
                  placeholder="Enter full billing address"
                  className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setShowEditPartyModal(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-[6px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEditParty || !editPartyName.trim()}
                onClick={handleUpdateParty}
                className="px-4 py-1.5 text-xs bg-[#4f158c] hover:bg-[#f76600] text-white rounded-[6px] font-semibold disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {savingEditParty ? 'Updating...' : 'Update Party'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Save Draft & Add Item in Item Master */}
      {showDraftPromptModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[10px] shadow-2xl border border-zinc-200 w-full max-w-md p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-[#f6f3f9] text-[#4f158c] flex items-center justify-center">
                  <Plus size={16} strokeWidth={2.5} />
                </div>
                <h3 className="font-bold text-sm text-[#4f158c]">Add Item in Item Master</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDraftPromptModal(false)}
                className="text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="text-xs text-zinc-600 space-y-3">
              <p>
                To create a new item, you will be redirected to the <strong>Item Master</strong> page. Would you like to save this sale invoice as a <strong>draft</strong> so your entered items and details are preserved when you return?
              </p>

              {/* Current Sale Status summary */}
              <div className="bg-[#f6f3f9] p-3 rounded-[6px] border border-[#9f73ce]/40 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Invoice No:</span>
                  <span className="font-bold text-[#181c32]">{invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Party:</span>
                  <span className="font-semibold text-[#181c32]">
                    {invoicePartyName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Items Added:</span>
                  <span className="font-semibold text-[#181c32]">
                    {billableLines.length} item(s)
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#9f73ce]/30 pt-1.5 mt-1">
                  <span className="font-bold text-[#4f158c]">Current Total:</span>
                  <span className="font-bold text-[#4f158c]">
                    ₹ {grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setShowDraftPromptModal(false)}
                className="w-full sm:w-auto px-3.5 py-2 text-xs text-zinc-600 hover:bg-zinc-100 rounded-[6px] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleProceedWithoutDraft}
                className="w-full sm:w-auto px-3.5 py-2 text-xs border border-[#4f158c] text-[#4f158c] hover:bg-[#f6f3f9] rounded-[6px] font-semibold cursor-pointer"
              >
                Proceed Without Saving
              </button>
              <button
                type="button"
                onClick={handleSaveDraftAndRedirect}
                className="w-full sm:w-auto px-4 py-2 text-xs bg-[#4f158c] hover:bg-[#f76600] text-white rounded-[6px] font-semibold transition-colors shadow-xs cursor-pointer"
              >
                Save Draft &amp; Add Item
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Quick Add Item (Primary Unit defaults to PCS; Secondary Unit in shortforms) */}
      {showAddItemModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] shadow-xl border border-zinc-200 w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <h3 className="font-bold text-sm text-[#4f158c]">Add New Item</h3>
              <button
                type="button"
                onClick={() => setShowAddItemModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Item Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="e.g. Fevicol, Century Ply 8x4"
                  className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-zinc-700 block mb-1">
                    Primary Unit <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={newItemPrimaryUom}
                    onChange={(e) => setNewItemPrimaryUom(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-[#6f6f6f] rounded-[6px] bg-white"
                  >
                    <option value="">PCS - PIECES</option>
                    <option value="cmv49w77i0000r0uehsg9w1k4">PCS - PIECES</option>
                    <option value="cmv49w77u0001r0ue720q111r">BOX - BOXES</option>
                    <option value="cmv49w7840005r0ue617e997f">BTL - BOTTLES</option>
                    <option value="cmv49w77a0004r0ues29e924h">SQF - SQUARE FEET</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-700 block mb-1">
                    Secondary Unit (Optional)
                  </label>
                  <select
                    value={newItemSecondaryUom}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewItemSecondaryUom(val);
                      if (val.startsWith('SQF')) {
                        setNewItemConversionSecQty(32);
                      } else {
                        setNewItemConversionSecQty(1);
                      }
                    }}
                    className="w-full px-3 py-1.5 text-xs border border-[#6f6f6f] rounded-[6px] bg-white"
                  >
                    <option value="">None (Primary Only)</option>
                    <option value="SQF-SQUARE FEET">SQF - SQUARE FEET</option>
                    <option value="BTL-BOTTLES">BTL - BOTTLES</option>
                    <option value="BOX-BOXES">BOX - BOXES</option>
                    <option value="PCS-PIECES">PCS - PIECES</option>
                    <option value="KGS-KILOGRAMS">KGS - KILOGRAMS</option>
                  </select>
                </div>
              </div>

              {newItemSecondaryUom && (
                <div className="p-3 bg-[#f6f3f9] border border-[#9f73ce] rounded-[6px]">
                  <span className="text-[11px] font-bold text-[#4f158c] block mb-1.5">
                    Conversion Rate
                  </span>
                  <div className="flex items-center gap-2 text-xs">
                    <input
                      type="number"
                      step="any"
                      min="0.0001"
                      value={newItemConversionRate}
                      onChange={(e) => setNewItemConversionRate(parseFloat(e.target.value) || 1)}
                      className="w-16 px-2 py-1 text-center font-bold text-xs border border-[#9f73ce] rounded bg-white"
                    />
                    <span className="font-semibold text-zinc-700">(PCS)</span>
                    <span className="font-bold text-[#4f158c]">=</span>
                    <input
                      type="number"
                      step="any"
                      min="0.0001"
                      value={newItemConversionSecQty}
                      onChange={(e) =>
                        setNewItemConversionSecQty(parseFloat(e.target.value) || 1)
                      }
                      className="w-16 px-2 py-1 text-center font-bold text-xs border border-[#9f73ce] rounded bg-white"
                    />
                    <span className="font-semibold text-zinc-700">
                      ({getShortUom(newItemSecondaryUom)})
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-zinc-700 block mb-1">
                    HSN / SAC Code
                  </label>
                  <input
                    type="text"
                    value={newItemHsnCode}
                    onChange={(e) => setNewItemHsnCode(e.target.value)}
                    placeholder="e.g. 4412, 4418, 8302"
                    list="hsn-suggestions"
                    className="w-full px-3 py-1.5 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c] font-mono font-semibold"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-700 block mb-1">
                    Default Rate / Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={newItemPrice}
                    onChange={(e) => setNewItemPrice(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-1.5 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddItemModal(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-[6px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingItem || !newItemName.trim()}
                onClick={handleCreateItem}
                className="px-4 py-1.5 text-xs bg-[#4f158c] hover:bg-[#f76600] text-white rounded-[6px] font-semibold disabled:opacity-50"
              >
                {savingItem ? 'Saving...' : 'Save Item'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Quick Add Bank */}
      {showAddBankModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] shadow-xl border border-zinc-200 w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <h3 className="font-bold text-sm text-[#4f158c]">Add Bank Account</h3>
              <button
                type="button"
                onClick={() => setShowAddBankModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-700 block mb-1">
                Bank Name &amp; Branch <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={newBankName}
                onChange={(e) => setNewBankName(e.target.value)}
                placeholder="e.g. HDFC Bank - Current A/c"
                className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                autoFocus
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddBankModal(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-[6px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingBank || !newBankName.trim()}
                onClick={handleCreateBank}
                className="px-4 py-1.5 text-xs bg-[#4f158c] hover:bg-[#f76600] text-white rounded-[6px] font-semibold disabled:opacity-50"
              >
                {savingBank ? 'Saving...' : 'Save Bank'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Quick Add General Ledger */}
      {showAddLedgerModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] shadow-xl border border-zinc-200 w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <h3 className="font-bold text-sm text-[#4f158c]">Add Ledger</h3>
              <button
                type="button"
                onClick={() => setShowAddLedgerModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Ledger Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newLedgerName}
                  onChange={(e) => setNewLedgerName(e.target.value)}
                  placeholder="e.g. Special Sales, Freight"
                  className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c]"
                  autoFocus
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddLedgerModal(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-[6px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingLedger || !newLedgerName.trim()}
                onClick={async () => {
                  setSavingLedger(true);
                  try {
                    const res = await fetch('/api/ledgers', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        name: newLedgerName.trim(),
                        groupId:
                          allLedgers.find((l) => l.group?.name === 'Income')?.group?.id ||
                          allLedgers[0]?.group?.id,
                      }),
                    });
                    const created = await res.json();
                    if (created && created.id) {
                      setAllLedgers((prev) => [...prev, created]);
                      setNewLedgerName('');
                      setShowAddLedgerModal(false);
                    }
                  } catch (e) {
                    console.error(e);
                  } finally {
                    setSavingLedger(false);
                  }
                }}
                className="px-4 py-1.5 text-xs bg-[#4f158c] hover:bg-[#f76600] text-white rounded-[6px] font-semibold disabled:opacity-50"
              >
                {savingLedger ? 'Saving...' : 'Add Ledger'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Create With AI Modal */}
      {showAiModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] shadow-xl border border-zinc-200 w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-[#4f158c]" />
                <h3 className="font-bold text-sm text-[#4f158c]">
                  HisabKitab AI Invoice Generator
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAiModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={16} />
              </button>
            </div>
            <div>
              <p className="text-xs text-zinc-600 mb-2">
                Paste receipt, WhatsApp text, or bill details. AI will automatically parse the
                party, quantities, unit of measurement, and prices.
              </p>
              <textarea
                rows={5}
                value={aiInvoiceText}
                onChange={(e) => setAiInvoiceText(e.target.value)}
                placeholder={
                  'Example:\nParty: Apex Hardware\nFevicol 10 PCS @ 250\nCentury Ply 4 PCS @ 1800'
                }
                className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c] font-mono"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAiModal(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-[6px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={aiProcessing || !aiInvoiceText.trim()}
                onClick={handleProcessAiInvoice}
                className="px-4 py-1.5 text-xs bg-[#4f158c] hover:bg-[#f76600] text-white rounded-[6px] font-semibold disabled:opacity-50"
              >
                {aiProcessing ? 'Analyzing...' : 'Parse & Populate Invoice'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 6: YouTube Video Tutorial Modal */}
      {showYoutubeModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] shadow-xl border border-zinc-200 w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <div className="flex items-center gap-2">
                <HisabKitabYouTubeSvg />
                <h3 className="font-bold text-sm text-[#181c32]">
                  How To Create A Sale Invoice in HisabKitab
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowYoutubeModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3 text-xs text-zinc-600">
              <div className="aspect-video bg-zinc-900 rounded-lg flex flex-col items-center justify-center text-white p-4 text-center">
                <HisabKitabYouTubeSvg />
                <span className="font-semibold text-sm mt-2">
                  HisabKitab Sales &amp; Invoicing Masterclass
                </span>
                <span className="text-[11px] text-zinc-400 mt-1">
                  Learn GST invoicing, Plywood Square Feet rate formula, and Secondary Units.
                </span>
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowYoutubeModal(false)}
                className="px-4 py-1.5 text-xs bg-[#4f158c] text-white rounded-[6px] font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: Barcode Scanner Modal */}
      {showBarcodeScanner && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] shadow-xl border border-zinc-200 w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <div className="flex items-center gap-2 text-[#4f158c]">
                <Barcode size={18} />
                <h3 className="font-bold text-sm">Barcode Scanner</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBarcodeScanner(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-700 block mb-1">
                Scan or enter item barcode / name:
              </label>
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const found = items.find((i) =>
                      i.name.toLowerCase().includes(barcodeInput.toLowerCase())
                    );
                    if (found) {
                      const emptyIdx = lineItems.findIndex((l) => !l.itemId);
                      const targetIdx = emptyIdx >= 0 ? emptyIdx : lineItems.length - 1;
                      handleItemSelect(targetIdx, found.id);
                      setShowBarcodeScanner(false);
                      setBarcodeInput('');
                    } else {
                      alert('Item not found for this barcode!');
                    }
                  }
                }}
                placeholder="Scan with handheld scanner or type..."
                className="w-full px-3 py-2 text-xs border border-[#6f6f6f] rounded-[6px] focus:outline-none focus:border-[#4f158c] font-mono"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowBarcodeScanner(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded-[6px]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 8: Sale Configuration Modal (#reactConfigurationModal) */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] shadow-xl border border-zinc-200 w-full max-w-xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <h3 className="font-bold text-base text-[#4f158c]">Sale Configuration</h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs max-h-[65vh] overflow-y-auto pr-1">
              <div className="space-y-2">
                <h4 className="font-bold text-[#4f158c] uppercase tracking-wider text-[11px]">
                  Header Configuration
                </h4>
                {[
                  { key: 'show_credit_period', label: 'Show Credit Period' },
                  { key: 'show_purchase_order_number_and_date', label: 'Show PO Number & Date' },
                  { key: 'show_phone_number', label: 'Show Phone Number' },
                  { key: 'show_shipping_address', label: 'Show Shipping Address' },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center justify-between p-2 rounded bg-[#f6f3f9] border border-[#9f73ce]/30 cursor-pointer"
                  >
                    <span className="font-medium text-[#181c32]">{opt.label}</span>
                    <input
                      type="checkbox"
                      checked={(saleConfig as any)[opt.key]}
                      onChange={(e) =>
                        setSaleConfig({ ...saleConfig, [opt.key]: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#4f158c] rounded"
                    />
                  </label>
                ))}
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-[#4f158c] uppercase tracking-wider text-[11px]">
                  Item Table &amp; Footer Configuration
                </h4>
                {[
                  { key: 'show_hsn_sac_code', label: 'Show HSN/SAC Code Column' },
                  { key: 'show_discount_1', label: 'Show Discount 1 Column' },
                  { key: 'show_upload_document', label: 'Show Upload Document' },
                  { key: 'show_bank_details', label: 'Show Bank Details' },
                  { key: 'show_terms_and_conditions', label: 'Show Terms & Conditions' },
                  { key: 'show_notes', label: 'Show Notes' },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center justify-between p-2 rounded bg-[#f6f3f9] border border-[#9f73ce]/30 cursor-pointer"
                  >
                    <span className="font-medium text-[#181c32]">{opt.label}</span>
                    <input
                      type="checkbox"
                      checked={(saleConfig as any)[opt.key]}
                      onChange={(e) =>
                        setSaleConfig({ ...saleConfig, [opt.key]: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#4f158c] rounded"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Decimal Precision Configuration (Admin Setting) */}
            <div className="p-3 bg-[#f6f3f9] rounded-lg border border-[#9f73ce]/40 space-y-2.5">
              <h4 className="font-bold text-[#4f158c] uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Calculator size={13} />
                <span>Decimal Places Precision (Admin Setting)</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">
                    Quantity &amp; SQF Decimal Places
                  </label>
                  <select
                    value={saleConfig.qtyDecimalPlaces ?? 2}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setSaleConfig({ ...saleConfig, qtyDecimalPlaces: val });
                    }}
                    className="w-full px-2.5 py-1.5 border border-[#9f73ce] rounded bg-white text-xs font-semibold text-[#4f158c] focus:outline-none"
                  >
                    <option value={0}>0 Decimals (e.g. 18)</option>
                    <option value={1}>1 Decimal (e.g. 17.8)</option>
                    <option value={2}>2 Decimals (Standard: e.g. 17.78)</option>
                    <option value={3}>3 Decimals (e.g. 17.778)</option>
                    <option value={4}>4 Decimals (e.g. 17.7778)</option>
                  </select>
                  <span className="text-[10px] text-zinc-500 mt-0.5 block">
                    Controls precision for Door (in ÷ 144) SQF, dimensions, &amp; quantities
                  </span>
                </div>

                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">
                    Rate &amp; Price Decimal Places
                  </label>
                  <select
                    value={saleConfig.rateDecimalPlaces ?? 2}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setSaleConfig({ ...saleConfig, rateDecimalPlaces: val });
                    }}
                    className="w-full px-2.5 py-1.5 border border-[#9f73ce] rounded bg-white text-xs font-semibold text-[#4f158c] focus:outline-none"
                  >
                    <option value={2}>2 Decimals (Standard: e.g. ₹85.00)</option>
                    <option value={3}>3 Decimals (e.g. ₹85.000)</option>
                    <option value={4}>4 Decimals (e.g. ₹85.0000)</option>
                  </select>
                  <span className="text-[10px] text-zinc-500 mt-0.5 block">
                    Controls precision for Rate/SQF, Unit Price, and totals
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200">
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.setItem(
                      'sale_decimal_config',
                      JSON.stringify({
                        qtyDecimalPlaces: saleConfig.qtyDecimalPlaces ?? 2,
                        rateDecimalPlaces: saleConfig.rateDecimalPlaces ?? 2,
                      })
                    );
                  } catch {}
                  setShowSettingsModal(false);
                }}
                className="px-5 py-2 text-xs bg-[#4f158c] hover:bg-[#f76600] text-white rounded-[6px] font-semibold cursor-pointer"
              >
                Save Configuration
              </button>
            </div>
          </div>
        </div>
      )}

      </div>

      {/* MODAL 9: Printable Tax Invoice / Bill Preview (Standard Black & White Rectangular Border Layout) */}
      {showBillPreview && (
      <div
        className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center p-2 sm:p-4 overflow-y-auto print:p-0 print:m-0 print:static print:bg-white print:overflow-visible print:block print:w-full print:h-auto print:border-none print:shadow-none"
      >
        <div className="my-4 w-full min-w-0 max-w-4xl rounded border border-zinc-400 bg-white shadow-2xl print:my-0 print:max-w-none print:border-0 print:shadow-none">
          {/* Modal Control Header (Hidden when printing) */}
          <div className="sticky top-[env(safe-area-inset-top)] z-10 flex items-center justify-between gap-2 rounded-t bg-[#181c32] px-3 text-white print-no-display print:hidden sm:px-5">
            <div className="flex min-w-0 flex-wrap items-center gap-2 py-2">
              <FileText size={15} />
              <span className="font-bold text-xs uppercase tracking-wide">
                Standard Tax Invoice Bill Preview
              </span>
              <span className="text-[10px] bg-zinc-700 px-2 py-0.5 rounded font-mono">
                IST: {invoiceTimestamp || getIstTimestamp()}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowBillPreview(false)}
              aria-label="Close bill preview"
              className="flex min-h-11 shrink-0 items-center gap-1 rounded px-2 text-xs font-semibold hover:bg-white/10 focus-visible:outline-2"
            >
              <X size={17} aria-hidden="true" />
              Close
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-white/10 bg-[#181c32] px-3 py-2.5 text-white print-no-display print:hidden sm:px-5">
            <InvoicePaperSelector size={printPaperSize} onChange={setPrintPaperSize} />

            {/* Checkbox for Bank / UPI Details */}
            <label className="flex items-center gap-1.5 text-xs text-zinc-200 cursor-pointer select-none hover:text-white bg-zinc-800 p-1 px-2.5 rounded border border-zinc-700">
              <input
                type="checkbox"
                checked={includeBankDetails}
                onChange={(e) => setIncludeBankDetails(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#f76600] rounded cursor-pointer"
              />
              <span className="font-semibold text-[11px]">Bank / UPI Details</span>
            </label>

            <a
              href={`/api/sales/pdf?invoice=${invoiceNumber}&size=${printPaperSize}&bank=${includeBankDetails}`}
              download={`${invoiceNumber}-${(invoicePartyName).replace(/[/\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim()}-${invoiceDate.replace(/[/\\:*?"<>|]/g, '-').trim()}.pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 transition-colors"
              title="Download Tax Invoice PDF"
            >
              <Download size={14} />
              <span>Download PDF</span>
            </a>

            <button
              type="button"
              onClick={() => setShowWhatsAppModal(true)}
              className="px-3.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 transition-colors"
              title="Send Bill Details to WhatsApp"
            >
              <MessageCircle size={14} />
              <span>Send to WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1 bg-white hover:bg-zinc-100 text-black rounded text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
            >
              <span>Print Bill</span>
            </button>
          </div>

            {/* Standard Black & White Printable Tax Invoice Container */}
            <InvoicePaper size={printPaperSize}>
              <div className="border-[1.5px] border-black bg-white text-black font-sans text-[11px] leading-tight print-invoice-container">
                {/* 1. Centered Invoice Header */}
                <div className="text-center py-1.5 border-b-[1.5px] border-black font-extrabold text-[13px] tracking-widest uppercase bg-zinc-50/80">
                  TAX INVOICE
                </div>

                {/* 2. Fixed Header Section (Company Info & Invoice Meta) */}
                <div className="grid grid-cols-12 border-b border-black">
                  {/* Left: Company Details */}
                  <div className="col-span-7 sm:col-span-7 border-r border-black p-2.5 space-y-1">
                    <h2 className="text-[14px] font-black uppercase tracking-wide">
                      Shri Sharda Traders
                    </h2>
                    <p className="text-[9.5px] text-zinc-700 font-medium">
                      Wholesale &amp; Retail: Commercial Plywood, Marine Ply, Veneers, Laminates, Flush Doors, Timber &amp; Adhesives
                    </p>
                    <p className="text-[10px]">
                      Near Sharda Vijay Saw Mill, Opposite Agrawal Bhavan, Nandurbar 425412
                    </p>
                    <p className="text-[10px] font-bold">
                      State: Maharashtra (Code: 27) &nbsp;|&nbsp; Dist. Nandurbar - 425412
                    </p>
                    <p className="text-[9.5px]">
                      Phone: 9372722722 / 9270702121
                    </p>
                  </div>

                  {/* Right: Invoice Metadata */}
                  <div className="col-span-5 sm:col-span-5 p-2.5 space-y-1 bg-zinc-50/40 font-mono text-[10.5px]">
                    <div className="flex justify-between">
                      <span className="font-bold font-sans">Invoice No:</span>
                      <span className="font-bold text-xs">{invoiceNumber}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-bold font-sans">Invoice Date:</span>
                      <span>{invoiceDate}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-bold font-sans">Bill Time (IST):</span>
                      <span>{invoiceClock(invoiceTimestamp || getIstTimestamp())}</span>
                    </div>
                    {poNumber && (
                      <div className="flex justify-between">
                        <span className="text-zinc-700 font-sans">PO No &amp; Date:</span>
                        <span>{poNumber} ({poDate || '—'})</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Party Details (Billed To) - Consignee section removed */}
                <div className="border-b border-black p-2.5 space-y-0.5">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-600 block">
                    Details of Receiver (Billed To):
                  </span>
                  <p className="font-bold text-[12px] uppercase">
                    {invoicePartyName}
                  </p>
                  <p className="text-[10px] whitespace-pre-line text-zinc-800">
                    {billingAddress || 'Local Counter Delivery / Nandurbar, Maharashtra'}
                  </p>
                  {gstin && (
                    <p className="text-[10px]">
                      <span className="font-semibold">GSTIN:</span>{' '}
                      <span className="font-mono font-bold">{gstin}</span>
                    </p>
                  )}
                  {partyPhone && (
                    <p className="text-[10px]">
                      <span className="font-semibold">Contact:</span> {partyPhone}
                    </p>
                  )}
                  <p className="text-[9.5px]">
                    <span className="font-semibold">State:</span> 27-Maharashtra (Code: 27)
                  </p>
                </div>

                {/* 4. Rectangular Items Table */}
                <div className="invoice-items w-full overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[10.5px]">
                    <thead>
                      <tr className="bg-zinc-100 font-bold border-b border-black">
                        <th className="py-1.5 px-1.5 border-r border-black w-8 text-center">Sr.</th>
                        <th className="py-1.5 px-2 border-r border-black">Item Description</th>
                        <th className="py-1.5 px-1.5 border-r border-black text-center w-16">HSN/SAC</th>
                        <th className="py-1.5 px-2 border-r border-black text-right w-16">Quantity</th>
                        <th className="py-1.5 px-2 border-r border-black text-right w-24">
                          Rate/Sec. UOM
                        </th>
                        <th className="py-1.5 px-2 border-r border-black text-right w-20">
                          Unit Rate (₹)
                        </th>
                        <th className="py-1.5 px-2 text-right w-24">Total (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {/* Actual Item Rows */}
                      {(() => {
                        const printableItems = lineItems.filter((line) => Boolean(line.itemId || line.itemName?.trim()));
                        const displayLines = printableItems.length > 0 ? printableItems : lineItems;
                        return (
                          <>
                            {displayLines.map((line, idx) => {
                              const quantityDisplay = getSalesQuantityDisplay(line);
                              const priceUnitSuffix = getSalesPriceUnitSuffix(line);
                              const hasSec = Boolean(line.secondaryUom) && !getSalesQuantityOptions(line).length;
                              return (
                                <tr key={line.id} className="border-b border-black">
                                  <td className="py-1.5 px-1.5 text-center border-r border-black font-medium">
                                    {idx + 1}
                                  </td>
                                  <td className="py-1.5 px-2 border-r border-black">
                                    <span className="font-bold uppercase text-[11px] block">
                                      {getPrintedItemName(line)}
                                    </span>
                                    {line.ledgerName && (
                                      <span className="text-[9px] text-zinc-600 block">
                                        Ledger: {line.ledgerName}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 px-1.5 text-center border-r border-black font-mono font-bold">
                                    {line.hsnCode || getDefaultHsnCode(line.itemName) || '—'}
                                  </td>
                                  <td className="py-1.5 px-2 text-right border-r border-black font-mono font-bold">
                                    <div>{quantityDisplay.quantity}{getSalesQuantityOptions(line).length ? ` ${quantityDisplay.uom}` : ''}</div>
                                  </td>
                                  <td className="py-1.5 px-2 text-right border-r border-black font-mono">
                                    {hasSec ? (
                                      <span>
                                        ₹{Number(line.ratePerSqft || 0).toFixed(saleConfig.rateDecimalPlaces ?? 2)} / {line.secondaryUom}
                                      </span>
                                    ) : (
                                      ''
                                    )}
                                  </td>
                                  <td className="py-1.5 px-2 text-right border-r border-black font-mono font-semibold">
                                    ₹{Number(getSalesUnitPriceDisplay(line) || 0).toFixed(saleConfig.rateDecimalPlaces ?? 2)}{priceUnitSuffix ? ` / ${priceUnitSuffix}` : ''}
                                  </td>
                                  <td className="py-1.5 px-2 text-right font-mono font-bold">
                                    ₹{Number(line.total || 0).toLocaleString('en-IN', {
                                      minimumFractionDigits: 2,
                                    })}
                                  </td>
                                </tr>
                              );
                            })}
                          </>
                        );
                      })()}
                    </tbody>

                    {/* Table Totals Footers */}
                    <tfoot>
                      {/* Subtotal / Quantity Total */}
                      <tr className="bg-zinc-50 border-t border-black font-bold">
                        <td colSpan={3} className="py-1.5 px-2 text-right border-r border-black">
                          Total Quantity:
                        </td>
                        <td className="py-1.5 px-2 text-right border-r border-black font-mono">
                          {totalQuantity.toFixed(2)}
                        </td>
                        <td colSpan={2} className="py-1.5 px-2 text-right border-r border-black">
                          Taxable Subtotal:
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono">
                          ₹{itemsTaxableValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>

                      {/* Additional Charges if present */}
                      {printableCharges.map(({ name, amount }, index) => (
                        <tr key={index} className="border-t border-black">
                          <td colSpan={6} className="py-1 px-2 text-right border-r border-black">
                            {name}
                          </td>
                          <td className="py-1 px-2 text-right font-mono font-semibold">
                            ₹{amount.toFixed(2)}
                          </td>
                        </tr>
                      ))}

                      {/* GST breakdown */}
                      <tr className="border-t border-black">
                        <td colSpan={6} className="py-1 px-2 text-right border-r border-black">
                          CGST ({(globalGstRate / 2).toFixed(1)}%) + SGST ({(globalGstRate / 2).toFixed(1)}%):
                        </td>
                        <td className="py-1 px-2 text-right font-mono font-semibold">
                          ₹{gstValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>

                      {/* Round off if any */}
                      {Number(roundOff) !== 0 && (
                        <tr className="border-t border-black">
                          <td colSpan={6} className="py-1 px-2 text-right border-r border-black">
                            Round Off:
                          </td>
                          <td className="py-1 px-2 text-right font-mono font-semibold">
                            {roundOff >= 0 ? '+' : ''}{roundOff.toFixed(2)}
                          </td>
                        </tr>
                      )}

                      {/* Grand Total Row with double-bordered accent */}
                      <tr className="border-t-[1.5px] border-black bg-zinc-100 font-extrabold text-[12px]">
                        <td colSpan={5} className="py-2 px-3 text-right border-r border-black uppercase tracking-wider">
                          Grand Total (₹):
                        </td>
                        <td colSpan={2} className="py-2 px-3 text-right font-mono text-[13px]">
                          ₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* 5. Payment Status & Settlement Box */}
                <div className="border-t border-black p-2.5 bg-zinc-50/60">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    {/* Status Badge & Mode Details */}
                    <div className="col-span-7 space-y-1">
                      <div className="flex items-center gap-2">
                        {effectivePaymentStatus === 'Paid' && (
                          <span className="inline-block px-2.5 py-0.5 border border-black font-black uppercase text-[10.5px] bg-black text-white">
                            STATUS: PAID
                          </span>
                        )}
                        {effectivePaymentStatus === 'Partially Paid' && (
                          <span className="inline-block px-2.5 py-0.5 border border-black font-black uppercase text-[10.5px] bg-zinc-200 text-black">
                            STATUS: PARTIAL
                          </span>
                        )}
                        {effectivePaymentStatus === 'Unpaid' && (
                          <span className="inline-block px-2.5 py-0.5 border border-black font-black uppercase text-[10.5px] bg-white text-black">
                            STATUS: UNPAID / DUE
                          </span>
                        )}
                        <span className="text-[10.5px] font-semibold">
                          Mode: <strong>{effectivePaymentStatus === 'Unpaid' ? 'Credit' : effectivePaymentMode}</strong>
                        </span>
                      </div>

                      {/* UPI ID & Transaction ID */}
                      {effectivePaymentStatus !== 'Unpaid' && effectivePaymentMode === 'UPI' && (
                        <div className="text-[10px] font-mono space-y-0.5 pt-0.5">
                          {effectiveUpiId && (
                            <div>
                              <span className="font-sans font-semibold">Customer UPI ID:</span>{' '}
                              <strong>{effectiveUpiId}</strong>
                            </div>
                          )}
                          {effectiveTransactionId && (
                            <div>
                              <span className="font-sans font-semibold">UPI Txn ID / UTR:</span>{' '}
                              <strong>{effectiveTransactionId}</strong>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Cheque / Bank Transfer Reference */}
                      {effectivePaymentStatus !== 'Unpaid' && (effectivePaymentMode === 'Bank Transfer' || effectivePaymentMode === 'Cheque') && effectiveTransactionId && (
                        <div className="text-[10px] font-mono pt-0.5">
                          <span className="font-sans font-semibold">
                            {effectivePaymentMode === 'Cheque' ? 'Cheque No:' : 'UTR / Ref No:'}
                          </span>{' '}
                          <strong>{effectiveTransactionId}</strong>
                        </div>
                      )}
                    </div>

                    {/* Amount Breakdown (Paid vs Due) */}
                    <div className="col-span-5 text-right font-mono text-[10.5px] space-y-0.5 border-l border-black pl-3">
                      <div className="flex justify-between">
                        <span className="font-sans text-zinc-600">Total Bill Amount:</span>
                        <span className="font-bold">₹{grandTotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans text-zinc-600">Amount Paid / Received:</span>
                        <span className="font-bold">₹{effectivePaidAmount.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between border-t border-black pt-0.5 font-bold">
                        <span className="font-sans">Balance Due:</span>
                        <span>₹{effectiveDueAmount.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 6. Amount in Words */}
                <div className="border-t border-black p-2 bg-zinc-50/30 text-[10.5px]">
                  <span className="font-semibold">Amount Chargeable (in words): </span>
                  <span className="font-bold underline">{numberToWords(grandTotal)}</span>
                </div>

                {/* 7. Bank Details vs Authorized Signatory (Terms & Conditions and Computer-generated footer removed) */}
                <div className="invoice-paper-footer grid grid-cols-12 border-t border-black">
                  {/* Left: Bank Details */}
                  <div className="col-span-7 border-r border-black p-2.5 space-y-1 min-h-[70px]">
                    {includeBankDetails && (
                      <>
                        <span className="font-bold uppercase text-[9.5px] tracking-wider block mb-0.5">
                          Bank Details for Payment (RTGS / NEFT / IMPS / UPI):
                        </span>
                        <p className="text-[10px] font-mono leading-snug">
                          <strong>Bank:</strong> HDFC Bank Ltd. &nbsp;|&nbsp; <strong>A/C:</strong> 50200084930219<br />
                          <strong>IFSC:</strong> HDFC0000214 &nbsp;|&nbsp; <strong>Branch:</strong> Nandurbar Main Branch<br />
                          <strong>UPI:</strong> 9372722722@upi
                        </p>
                      </>
                    )}
                  </div>

                  {/* Right: Authorized Signatory */}
                  <div className="col-span-5 p-2.5 flex flex-col justify-between text-right">
                    <div className="font-bold text-[10.5px] uppercase">
                      For Shri Sharda Traders
                    </div>
                    <div className="pt-12 text-center text-[10px] italic text-zinc-600">
                      [ Authorised Signatory ]
                    </div>
                  </div>
                </div>
              </div>
            </InvoicePaper>
          </div>
        </div>
      )}

      {showChallanPreview && (
        <DeliveryChallanPreview
          data={{
            challanNumber: invoiceNumber,
            challanDate: invoiceDate,
            timestamp: invoiceTimestamp || getIstTimestamp(),
            partyName: invoicePartyName,
            billingAddress,
            shippingAddress,
            invoiceReference: invoiceNumber,
            transport: 'By Road / Local Delivery',
            gstin,
            contact: partyPhone,
            items: lineItems
              .filter((line) => line.itemId || line.itemName.trim())
              .map(toChallanPrintItem),
          }}
          onClose={() => setShowChallanPreview(false)}
        />
      )}

      {/* MODAL: Import from Delivery Challan */}
      {showChallanImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden border border-zinc-200">
            <div className="px-5 py-3 bg-[#420f48] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck size={17} />
                <h3 className="font-bold text-sm tracking-wide">
                  Import from Delivery Challan (Unbilled Challans)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowChallanImportModal(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-zinc-400" />
                <input
                  type="text"
                  placeholder="Search by challan #, party name..."
                  value={challanImportSearch}
                  onChange={(e) => setChallanImportSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                />
              </div>

              <div className="max-h-80 overflow-y-auto border border-zinc-200 rounded">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-zinc-100 text-zinc-700 font-semibold sticky top-0">
                    <tr>
                      <th className="p-2.5">Challan No</th>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Party / Customer</th>
                      <th className="p-2.5">Goods Dispatched</th>
                      <th className="p-2.5 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {unbilledChallans.filter(
                      (c) =>
                        c.challanNumber.toLowerCase().includes(challanImportSearch.toLowerCase()) ||
                        c.partyName.toLowerCase().includes(challanImportSearch.toLowerCase())
                    ).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-zinc-400">
                          No pending unbilled delivery challans found.
                        </td>
                      </tr>
                    ) : (
                      unbilledChallans
                        .filter(
                          (c) =>
                            c.challanNumber.toLowerCase().includes(challanImportSearch.toLowerCase()) ||
                            c.partyName.toLowerCase().includes(challanImportSearch.toLowerCase())
                        )
                        .map((c) => {
                          let pData: any = null;
                          if (c.itemsJson) {
                            try {
                              pData = typeof c.itemsJson === 'string' ? JSON.parse(c.itemsJson) : c.itemsJson;
                            } catch {}
                          }
                          const itms = pData?.items && Array.isArray(pData.items) ? pData.items : [];

                          return (
                            <tr key={c.id} className="hover:bg-purple-50/40 transition-colors">
                              <td className="p-2.5 font-mono font-bold text-[#420f48]">{c.challanNumber}</td>
                              <td className="p-2.5 text-zinc-600">{c.challanDate}</td>
                              <td className="p-2.5 font-medium text-zinc-800">{c.partyName}</td>
                              <td className="p-2.5">
                                <span className="font-semibold text-zinc-700">
                                  {itms.length} item{itms.length === 1 ? '' : 's'}
                                </span>
                              </td>
                              <td className="p-2.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => {
                                    router.push(`/company/sales/create?fromChallan=${encodeURIComponent(c.challanNumber)}`);
                                    setShowChallanImportModal(false);
                                  }}
                                  className="px-3 py-1 bg-[#420f48] hover:bg-[#5b1563] text-white rounded text-xs font-semibold cursor-pointer transition-colors shadow-xs"
                                >
                                  Load into Bill
                                </button>
                              </td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowChallanImportModal(false)}
                  className="px-4 py-1.5 text-zinc-600 hover:bg-zinc-100 rounded border border-zinc-300 text-xs font-medium cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Notification Toast (Non-ARIA live) */}
      {notificationMsg && (
        <div className="fixed bottom-6 right-6 z-[9999] pointer-events-none transition-all duration-200 transform translate-y-0">
          <div className="bg-zinc-900/95 text-white px-4 py-2.5 rounded-lg shadow-xl border border-zinc-700/80 text-xs font-semibold flex items-center gap-2 backdrop-blur-xs">
            <Check size={14} className="text-emerald-400 shrink-0" strokeWidth={2.5} />
            <span>{notificationMsg}</span>
          </div>
        </div>
      )}

      {/* KEYBOARD SHORTCUTS CHEAT SHEET MODAL (F1 or ?) */}
      {showShortcutsModal && (
        <div
          className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 backdrop-blur-2xs p-4"
          onClick={() => setShowShortcutsModal(false)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl max-w-2xl w-full border border-zinc-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-3.5 bg-gradient-to-r from-[#4f158c] to-[#3d106d] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Keyboard size={18} />
                <h3 className="font-bold text-sm">Keyboard Shortcuts & Accessibility Guide</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="text-white/80 hover:text-white p-1 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Content Body */}
            <div className="p-5 max-h-[75vh] overflow-y-auto space-y-4 text-xs text-zinc-700">
              {/* Grid 1: Navigation & Fast Entry */}
              <div>
                <h4 className="font-bold text-[#4f158c] uppercase tracking-wider text-[10.5px] mb-2 border-b border-purple-100 pb-1">
                  Grid Navigation & Data Entry
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Next Cell / Auto-Add Row</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      Enter
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Move Between Rows</span>
                    <div className="flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                        ↑
                      </kbd>
                      <kbd className="px-1.5 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                        ↓
                      </kbd>
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Standard Next / Prev Cell</span>
                    <div className="flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                        Tab
                      </kbd>
                      <kbd className="px-1.5 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                        Shift+Tab
                      </kbd>
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Inline Math Evaluation</span>
                    <div className="flex items-center gap-1">
                      <code className="text-[11px] font-mono text-purple-700 bg-purple-50 px-1 rounded">10+5</code>
                      <span className="text-[10px] text-zinc-400">or</span>
                      <code className="text-[11px] font-mono text-purple-700 bg-purple-50 px-1 rounded">8*4</code>
                    </div>
                  </div>
                </div>
              </div>

              {/* Grid 2: Undo, Redo, Rows */}
              <div>
                <h4 className="font-bold text-[#4f158c] uppercase tracking-wider text-[10.5px] mb-2 border-b border-purple-100 pb-1">
                  Row Actions & History
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Undo Action</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      Ctrl + Z
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Redo Action</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      Ctrl + Shift + Z
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Delete Selected Row(s)</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      Delete
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Duplicate Active Row</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      Alt + D
                    </kbd>
                  </div>
                </div>
              </div>

              {/* Grid 3: Invoice & System Actions */}
              <div>
                <h4 className="font-bold text-[#4f158c] uppercase tracking-wider text-[10.5px] mb-2 border-b border-purple-100 pb-1">
                  Invoice & Master Shortcuts
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Save Sale Invoice</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      Ctrl + S
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Print Bill Preview</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      Ctrl + P
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Add Item (Item Master)</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      Alt + C
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Add New Ledger</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      Alt + L
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Close Modals / Overlays</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      Escape
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700">Toggle Shortcuts Guide</span>
                    <kbd className="px-2 py-0.5 bg-white border border-zinc-300 rounded shadow-2xs font-mono font-bold text-zinc-800">
                      F1 or ?
                    </kbd>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 bg-zinc-50 border-t border-zinc-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="px-4 py-1.5 bg-[#4f158c] hover:bg-[#3d106d] text-white rounded-md font-semibold text-xs transition-colors cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
      {/* WhatsApp Send Modal */}
      {showWhatsAppModal && (
        <div className="fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="bg-emerald-600 px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-white/20 rounded-lg">
                  <MessageCircle size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-wide">Send Invoice on WhatsApp</h3>
                  <p className="text-[11px] text-emerald-100">
                    Tax Invoice #{invoiceNumber} • {invoicePartyName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWhatsAppModal(false)}
                className="text-white/80 hover:text-white p-1 rounded-md hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                  Recipient WhatsApp Number
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-3 flex items-center gap-1 text-xs font-bold text-zinc-600 select-none border-r border-zinc-300 pr-2">
                    <span>🇮🇳 +91</span>
                  </div>
                  <input
                    type="tel"
                    placeholder="Enter 10-digit mobile number"
                    value={whatsAppModalPhone}
                    onChange={(e) => setWhatsAppModalPhone(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSendWhatsAppCreate();
                      }
                    }}
                    autoFocus
                    className="w-full pl-20 pr-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-zinc-50/50"
                  />
                </div>
                <p className="text-[10px] text-zinc-500 mt-1">
                  Default country code is set to +91 (India).
                </p>
              </div>

              {/* Message Summary Preview Box */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3 text-xs space-y-1.5">
                <div className="flex justify-between font-bold text-zinc-800">
                  <span>Customer:</span>
                  <span>{invoicePartyName}</span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>Total Amount:</span>
                  <span className="font-mono font-bold text-zinc-900">
                    ₹{Number(grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>Payment Status:</span>
                  <span className={`font-semibold ${paymentStatus === 'Paid' ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {effectivePaymentStatus === 'Partially Paid' ? 'Partial' : effectivePaymentStatus}
                  </span>
                </div>
                <label className="flex items-center justify-between text-zinc-700 text-[11px] pt-1.5 border-t border-zinc-200 cursor-pointer select-none">
                  <span className="font-semibold">Include Bank & UPI Details:</span>
                  <input
                    type="checkbox"
                    checked={includeBankDetails}
                    onChange={(e) => setIncludeBankDetails(e.target.checked)}
                    className="w-4 h-4 accent-[#f76600] rounded cursor-pointer"
                  />
                </label>
                {selectedPartyId && selectedPartyId !== 'counter' && (
                  <label className="flex items-center gap-2 text-zinc-700 text-[11px] pt-1.5 border-t border-zinc-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={savePhoneToContact}
                      onChange={(e) => setSavePhoneToContact(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                    />
                    <span className="font-semibold text-emerald-800">
                      Save phone number permanently to contact in database
                    </span>
                  </label>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-zinc-50 px-5 py-3 border-t border-zinc-200 flex items-center justify-between gap-2">
              <a
                href={`/api/sales/pdf?invoice=${invoiceNumber}&size=${printPaperSize}&bank=${includeBankDetails}`}
                download={`${invoiceNumber}-${(invoicePartyName).replace(/[/\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim()}-${invoiceDate.replace(/[/\\:*?"<>|]/g, '-').trim()}.pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 border border-rose-300 rounded-lg transition-colors flex items-center gap-1.5"
                title="Download Invoice PDF"
              >
                <Download size={14} />
                <span>Download PDF</span>
              </a>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowWhatsAppModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-200 border border-zinc-300 rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSendWhatsAppCreate}
                  className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <MessageCircle size={15} />
                  <span>Send PDF on WhatsApp</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
