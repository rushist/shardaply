'use client';

import { formatPartyName } from '@/lib/partyName';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  FileText,
  Printer,
  X,
  Plus,
  Trash2,
  CheckCircle2,
  ArrowRight,
  Clock,
  Sparkles,
  Search,
  Building2,
  Boxes,
  HelpCircle,
  AlertCircle,
  Copy,
  ChevronDown,
} from 'lucide-react';
import { COMMON_HSN_CODES, getDefaultHsnCode, getPrintedItemName } from '@/lib/hsn';
import { getCatalogDimensionDefaults } from '@/lib/catalogDimensionDefaults';
import CatalogItemInput from '@/components/CatalogItemInput';
import ChallanQuickItemForm from '@/components/ChallanQuickItemForm';

interface PartyOption {
  id: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  gstin?: string | null;
}

interface ItemOption {
  id: string;
  name: string;
  hsnCode?: string | null;
  primaryUom?: { name: string; uqc?: string } | null;
  secondaryUom?: string | null;
  purchasePrice?: number | null;
  primaryUomPrice?: number | null;
  gstRate?: number | null;
  group?: { name: string } | null;
}

interface LineItem {
  id: string;
  itemId?: string;
  itemName: string;
  hsnCode?: string;
  hasDimensions: boolean;
  dimUnit: 'ft' | 'inch';
  length: number;
  width: number;
  quantity: number;
  uom: string;
  secondaryUom: string;
  totalSqft: number;
  conversionNote?: string;
  rateType: 'per_sqft' | 'per_unit';
  rate: number;
  discountPct: number;
  taxableValue: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

const createEmptyLineItem = (): LineItem => ({
  id: Math.random().toString(),
  itemId: '',
  itemName: '',
  hsnCode: '',
  hasDimensions: false,
  dimUnit: 'ft',
  length: 0,
  width: 0,
  quantity: 1,
  uom: 'PCS',
  secondaryUom: '',
  totalSqft: 0,
  conversionNote: '',
  rateType: 'per_unit',
  rate: 0,
  discountPct: 0,
  taxableValue: 0,
  gstRate: 0,
  cgst: 0,
  sgst: 0,
  igst: 0,
  total: 0,
});

const getTodayIstDate = (): string => {
  try {
    const parts = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(new Date());
    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '';
    return `${getPart('day')}-${getPart('month')}-${getPart('year')}`;
  } catch {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
};

const getIstTimestamp = (): string => {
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
    }).formatToParts(new Date());
    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '';
    return `${getPart('day')}-${getPart('month')}-${getPart('year')} ${getPart('hour')}:${getPart('minute')}:${getPart('second')} ${(getPart('dayPeriod') || '').toUpperCase()} IST`;
  } catch {
    return new Date().toLocaleString('en-IN') + ' IST';
  }
};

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

export default function CreateEstimateQuotePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editEstimateId = searchParams.get('id');
  const [activeEstimateId, setActiveEstimateId] = useState<string | null>(editEstimateId);

  // Master lists
  const [parties, setParties] = useState<PartyOption[]>([]);
  const [items, setItems] = useState<ItemOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Document Info
  const [documentNumber, setDocumentNumber] = useState('');
  const [documentDate, setDocumentDate] = useState(getTodayIstDate());
  const [validFor, setValidFor] = useState('30 Days');
  const [title, setTitle] = useState('');
  const [autoSyncTime, setAutoSyncTime] = useState(true);
  const [currentTimeStr, setCurrentTimeStr] = useState(getIstTimestamp());

  // Party Details
  const [selectedPartyId, setSelectedPartyId] = useState('counter');
  const [partyName, setPartyName] = useState('Counter Sales');
  const [billingAddress, setBillingAddress] = useState('Local Client Site / Store');
  const [shippingAddress, setShippingAddress] = useState('Local Client Site / Store');
  const [partyGstin, setPartyGstin] = useState('');
  const [partyPhone, setPartyPhone] = useState('');

  // Line items
  const [lineItems, setLineItems] = useState<LineItem[]>([createEmptyLineItem()]);

  // Round Off & Terms
  const [roundOff, setRoundOff] = useState(0);
  const [terms, setTerms] = useState(
    '1. Rates quoted are valid for 30 days from document date.\n2. 50% Advance with confirmation, balance prior to dispatch.\n3. Goods once dispatched will not be taken back.\n4. Delivery within 3 to 5 business days after order confirmation.'
  );

  // Modals
  const [showPreview, setShowPreview] = useState(false);
  const [showAddItemModal, setShowAddItemModal] = useState(false);


  // Auto-sync IST timestamp clock
  useEffect(() => {
    if (!autoSyncTime) return;
    const interval = setInterval(() => {
      setCurrentTimeStr(getIstTimestamp());
    }, 1000);
    return () => clearInterval(interval);
  }, [autoSyncTime]);

  // Load masters & next document number
  useEffect(() => {
    async function init() {
      try {
        setLoading(true);
        const [pRes, iRes, eRes] = await Promise.all([
          fetch('/api/ledgers'),
          fetch('/api/items'),
          fetch('/api/estimates'),
        ]);

        if (pRes.ok) {
          const pData = await pRes.json();
          if (Array.isArray(pData)) setParties(pData);
        }

        if (iRes.ok) {
          const iData = await iRes.json();
          if (Array.isArray(iData)) setItems(iData);
        }

        if (eRes.ok) {
          const eData = await eRes.json();
          if (Array.isArray(eData)) {
            const numericList = eData
              .map((e: any) => parseInt(String(e.documentNumber).replace(/\D/g, ''), 10))
              .filter((n: number) => !isNaN(n) && n > 0);
            const maxNum = numericList.length > 0 ? Math.max(...numericList) : 1000;
            setDocumentNumber(`EST-${maxNum >= 1000 ? maxNum + 1 : 1001}`);
          }
        }

        // If edit mode
        if (editEstimateId) {
          const singleRes = await fetch(`/api/estimates?id=${editEstimateId}`);
          if (singleRes.ok) {
            const est = await singleRes.json();
            if (est) {
              setActiveEstimateId(est.id);
              setDocumentNumber(est.documentNumber);
              setDocumentDate(est.documentDate);
              setPartyName(est.partyName);
              setBillingAddress(est.billingAddress || '');
              setShippingAddress(est.shippingAddress || '');
              setPartyGstin(est.gstin || '');
              setTitle(est.title || '');
              setValidFor(est.validFor || '30 Days');
              if (est.termsConditions) setTerms(est.termsConditions);
              if (est.invoiceTime) setCurrentTimeStr(est.invoiceTime);

              if (est.itemsJson) {
                try {
                  const parsed = typeof est.itemsJson === 'string' ? JSON.parse(est.itemsJson) : est.itemsJson;
                  const rawItems = Array.isArray(parsed) ? parsed : parsed.items || [];
                  if (rawItems.length > 0) {
                    setLineItems(
                      rawItems.map((it: any) => ({
                        id: it.id || Math.random().toString(),
                        itemId: it.itemId || '',
                        itemName: it.itemName || '',
                        hsnCode: it.hsnCode || getDefaultHsnCode(it.itemName),
                        hasDimensions: Boolean(it.hasDimensions),
                        dimUnit: it.dimUnit || 'ft',
                        length: Number(it.length) || 0,
                        width: Number(it.width) || 0,
                        quantity: Number(it.quantity) || 1,
                        uom: it.uom || 'PCS',
                        secondaryUom: it.secondaryUom || '',
                        totalSqft: Number(it.totalSqft) || 0,
                        conversionNote: it.conversionNote || '',
                        rateType: it.rateType || 'per_unit',
                        rate: Number(it.rate) || 0,
                        discountPct: Number(it.discountPct) || 0,
                        taxableValue: Number(it.taxableValue) || 0,
                        gstRate: Number(it.gstRate) || 0,
                        cgst: Number(it.cgst) || 0,
                        sgst: Number(it.sgst) || 0,
                        igst: Number(it.igst) || 0,
                        total: Number(it.total) || 0,
                      }))
                    );
                  }
                } catch (e) {
                  console.error('Failed to parse estimate items:', e);
                }
              }
            }
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [editEstimateId]);

  // Recalculate row
  const recalcRow = (item: LineItem): LineItem => {
    const qty = Number(item.quantity) || 0;
    const len = Number(item.length) || 0;
    const wid = Number(item.width) || 0;
    const rate = Number(item.rate) || 0;
    const discPct = Number(item.discountPct) || 0;
    const gstRate = Number(item.gstRate) || 0;

    let sqft = 0;
    if (item.hasDimensions && len > 0 && wid > 0) {
      sqft = item.dimUnit === 'inch' ? ((len * wid) / 144) * qty : len * wid * qty;
    }
    const finalSqft = parseFloat(sqft.toFixed(2));

    let conversionNote = '';
    if (item.hasDimensions && len > 0 && wid > 0) {
      const perPc = item.dimUnit === 'inch' ? (len * wid) / 144 : len * wid;
      conversionNote = `1 ${item.uom || 'PCS'} (${len}${item.dimUnit === 'inch' ? '″' : '′'}×${wid}${item.dimUnit === 'inch' ? '″' : '′'}) = ${perPc.toFixed(2)} SQF`;
    }

    let baseGross = 0;
    if (item.rateType === 'per_sqft' && finalSqft > 0) {
      baseGross = finalSqft * rate;
    } else {
      baseGross = qty * rate;
    }

    const discountAmt = (baseGross * discPct) / 100;
    const taxable = Math.max(0, parseFloat((baseGross - discountAmt).toFixed(2)));

    const isInterState = partyGstin && !partyGstin.startsWith('24');
    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    if (isInterState) {
      igst = parseFloat(((taxable * gstRate) / 100).toFixed(2));
    } else {
      cgst = parseFloat(((taxable * (gstRate / 2)) / 100).toFixed(2));
      sgst = parseFloat(((taxable * (gstRate / 2)) / 100).toFixed(2));
    }

    const total = parseFloat((taxable + cgst + sgst + igst).toFixed(2));

    return {
      ...item,
      totalSqft: finalSqft,
      conversionNote,
      taxableValue: taxable,
      cgst,
      sgst,
      igst,
      total,
    };
  };

  const updateLineItem = (id: string, updates: Partial<LineItem>) => {
    setLineItems((prev) =>
      prev.map((line) => {
        if (line.id !== id) return line;
        const merged = { ...line, ...updates };
        return recalcRow(merged);
      })
    );
  };

  const handleItemSelect = (id: string, itemNameVal: string, selected?: ItemOption) => {
    const found = selected ?? items.find(
      (i) => i.name.toLowerCase() === itemNameVal.trim().toLowerCase()
    );

    if (found) {
      const { primaryUom, secondaryUom, hasDimensions, dimUnit, length, width } = getCatalogDimensionDefaults(found);
      const rateVal = found.primaryUomPrice || 0;
      const hsn = found.hsnCode || getDefaultHsnCode(found.name);

      updateLineItem(id, {
        itemId: found.id,
        itemName: found.name,
        hsnCode: hsn,
        hasDimensions,
        dimUnit,
        length,
        width,
        uom: primaryUom,
        secondaryUom,
        rateType: 'per_unit',
        rate: rateVal,
        gstRate: found.gstRate ?? 0,
      });
    } else {
      const dimMatch = itemNameVal.match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
      const isDoor = itemNameVal.toLowerCase().includes('door');
      const hasDims = Boolean(dimMatch);
      const unit: 'ft' | 'inch' = isDoor ? 'inch' : 'ft';
      const len = dimMatch ? parseFloat(dimMatch[1]) : 0;
      const wid = dimMatch ? parseFloat(dimMatch[2]) : 0;

      updateLineItem(id, {
        itemId: '',
        itemName: itemNameVal,
        hsnCode: getDefaultHsnCode(itemNameVal),
        hasDimensions: hasDims,
        dimUnit: unit,
        length: len,
        width: wid,
      });
    }

    // Auto-add next line if on last row
    setLineItems((prev) => {
      const idx = prev.findIndex((l) => l.id === id);
      const isLast = idx === prev.length - 1;
      const hasTrailingEmpty = prev.slice(idx + 1).some((l) => !l.itemName.trim());
      if ((isLast || !hasTrailingEmpty) && itemNameVal.trim()) {
        return [...prev, createEmptyLineItem()];
      }
      return prev;
    });
  };

  const handleAddLineItem = () => {
    setLineItems((prev) => [...prev, createEmptyLineItem()]);
  };

  const handleRemoveLineItem = (id: string) => {
    if (lineItems.length === 1) return;
    setLineItems((prev) => prev.filter((l) => l.id !== id));
  };

  const handleSelectParty = (ledgerId: string) => {
    setSelectedPartyId(ledgerId);
    if (ledgerId === 'counter') {
      setPartyName('Counter Sales');
      setBillingAddress('Local Client Site / Store');
      setShippingAddress('Local Client Site / Store');
      setPartyGstin('');
      setPartyPhone('');
    } else {
      const p = parties.find((l) => l.id === ledgerId);
      if (p) {
        setPartyName(p.name);
        setBillingAddress(p.address || 'Address on record');
        setShippingAddress(p.address || 'Same as billing address');
        setPartyGstin(p.gstin || '');
        setPartyPhone(p.phone || '');
      }
    }
  };

  // Calculations
  const validItems = lineItems.filter((l) => Boolean(l.itemName.trim() || l.rate > 0));
  const subtotalTaxable = validItems.reduce((acc, l) => acc + l.taxableValue, 0);
  const totalCgst = validItems.reduce((acc, l) => acc + l.cgst, 0);
  const totalSgst = validItems.reduce((acc, l) => acc + l.sgst, 0);
  const totalIgst = validItems.reduce((acc, l) => acc + l.igst, 0);
  const totalTax = totalCgst + totalSgst + totalIgst;
  const rawTotal = subtotalTaxable + totalTax + Number(roundOff);
  const finalGrandTotal = Math.max(0, parseFloat(rawTotal.toFixed(2)));

  const totalQuantity = validItems.reduce((acc, l) => acc + Number(l.quantity || 0), 0);
  const totalSqftSum = validItems.reduce((acc, l) => acc + (l.hasDimensions ? Number(l.totalSqft || 0) : 0), 0);

  // Group by HSN for Tax Analysis Table
  const hsnSummaryMap = validItems.reduce((acc: any, curr) => {
    const code = curr.hsnCode || 'Unspecified';
    if (!acc[code]) {
      acc[code] = {
        hsnCode: code,
        taxable: 0,
        cgstRate: curr.gstRate / 2,
        cgstAmt: 0,
        sgstRate: curr.gstRate / 2,
        sgstAmt: 0,
        igstRate: curr.gstRate,
        igstAmt: 0,
        totalTax: 0,
      };
    }
    acc[code].taxable += curr.taxableValue;
    acc[code].cgstAmt += curr.cgst;
    acc[code].sgstAmt += curr.sgst;
    acc[code].igstAmt += curr.igst;
    acc[code].totalTax += curr.cgst + curr.sgst + curr.igst;
    return acc;
  }, {});
  const hsnSummaryList = Object.values(hsnSummaryMap) as any[];

  // Save Estimate / Quotation
  const handleSave = async (redirectAction: 'print' | 'new' | 'list' = 'list') => {
    if (saving) return;
    if (!documentNumber.trim()) {
      alert('Please enter a valid Estimate / Quotation number');
      return;
    }
    if (validItems.length === 0) {
      alert('Please add at least one line item to the quotation');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        id: activeEstimateId || undefined,
        createOnly: !activeEstimateId,
        documentNumber: documentNumber.trim(),
        documentDate,
        partyName: partyName.trim() || 'Counter Sales',
        title: title.trim() || undefined,
        gstin: partyGstin.trim() || undefined,
        validFor: validFor.trim() || '30 Days',
        billingAddress: billingAddress.trim() || undefined,
        shippingAddress: shippingAddress.trim() || undefined,
        taxableValue: subtotalTaxable,
        cgst: totalCgst,
        sgst: totalSgst,
        igst: totalIgst,
        cess: 0,
        roundOff: Number(roundOff) || 0,
        totalAmount: finalGrandTotal,
        status: 'Pending',
        invoiceTime: currentTimeStr,
        itemsJson: JSON.stringify({
          items: validItems,
          billingAddress,
          shippingAddress,
          partyPhone,
          partyGstin,
          termsConditions: terms,
          invoiceTime: currentTimeStr,
        }),
        termsConditions: terms,
      };

      const res = await fetch('/api/estimates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        alert(err.error || 'Failed to save estimate');
        return;
      }

      const savedEstimate = await res.json();
      setActiveEstimateId(savedEstimate.id);

      if (redirectAction === 'print') {
        setShowPreview(true);
      } else if (redirectAction === 'new') {
        setActiveEstimateId(null);
        window.history.replaceState({}, '', '/company/income-estimate-quote/create');
        setTitle('');
        setPartyGstin('');
        setPartyPhone('');
        setRoundOff(0);
        setValidFor('30 Days');
        setAutoSyncTime(true);
        setCurrentTimeStr(getIstTimestamp());
        // Clear for new quote
        setDocumentDate(getTodayIstDate());
        setPartyName('Counter Sales');
        setSelectedPartyId('counter');
        setBillingAddress('Local Client Site / Store');
        setShippingAddress('Local Client Site / Store');
        setLineItems([createEmptyLineItem()]);
        // Increment document number
        const nextNum = parseInt(documentNumber.replace(/\D/g, ''), 10);
        setDocumentNumber(`EST-${nextNum ? nextNum + 1 : 1001}`);
        alert('Estimate / Quotation saved successfully!');
      } else {
        router.push('/company/income-estimate-quote');
      }
    } catch (e) {
      console.error(e);
      alert('Network error while saving estimate');
    } finally {
      setSaving(false);
    }
  };

  // Convert to Sales Invoice
  const handleConvertToSale = () => {
    if (validItems.length === 0) {
      alert('Please add items before converting to Sales Bill');
      return;
    }
    // Encode items into sessionStorage and redirect to /company/sales/create
    const quoteData = {
      partyName,
      documentDate,
      billingAddress,
      shippingAddress,
      partyGstin,
      lineItems: validItems,
      estimateNumber: documentNumber,
    };
    sessionStorage.setItem('convert_estimate_to_sale', JSON.stringify(quoteData));
    router.push(`/company/sales/create?fromEstimate=${encodeURIComponent(documentNumber)}`);
  };

  return (
    <div className="p-3 sm:p-5 max-w-7xl mx-auto space-y-4 text-xs font-sans pb-24">
      {/* 1. Top Breadcrumb & Header Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 sm:p-4 rounded-md border border-zinc-200 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-gradient-to-tr from-amber-500 to-orange-500 text-white rounded-md shadow-xs">
            <FileText size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold text-zinc-800 tracking-tight">
                {activeEstimateId ? 'Edit Quotation / Estimate' : 'New Estimate / Quotation'}
              </h1>
              <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded border border-amber-300 uppercase tracking-wide">
                Price Quote
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">
              Create professional price quotes with dimensions, HSN codes, and auto-tax breakdown (no accounting ledger impact until billed).
            </p>
          </div>
        </div>

        {/* Live IST Sync Time & Convert Action */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Convert to Sales Bill Button */}
          <button
            type="button"
            onClick={handleConvertToSale}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-semibold text-xs shadow-xs transition-colors cursor-pointer"
            title="Convert this quote into a finalized Sales Bill"
          >
            <span>Convert to Sale Bill</span>
            <ArrowRight size={13} />
          </button>

          {/* Preview Button */}
          <button
            type="button"
            onClick={() => setShowPreview(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 border border-zinc-300 rounded font-medium text-xs shadow-xs transition-colors cursor-pointer"
          >
            <Printer size={13} />
            <span>Preview Quote</span>
          </button>

          {/* Auto Sync Time Toggle */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 bg-purple-50/60 border border-purple-200 rounded font-mono text-[11px] text-[#420f48]">
            <Clock size={12} className="text-[#420f48]" />
            <span className="font-semibold">{currentTimeStr}</span>
            <label className="flex items-center gap-1 ml-1 cursor-pointer select-none text-[10px] text-zinc-600 font-sans">
              <input
                type="checkbox"
                checked={autoSyncTime}
                onChange={(e) => setAutoSyncTime(e.target.checked)}
                className="rounded text-[#420f48] focus:ring-0"
              />
              <span>Live IST</span>
            </label>
          </div>
        </div>
      </div>

      {/* 2. Document & Party Details Card */}
      <div className="bg-white p-4 rounded-md border border-zinc-200 shadow-xs space-y-4">
        {/* Meta Row: Doc No, Date, Validity, Title */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-zinc-700 font-semibold mb-1">
              Estimate / Quote No. <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              placeholder="EST-1001"
              className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] font-mono font-bold text-xs"
            />
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1 flex items-center justify-between">
              <span>Quote Date</span>
              <button
                type="button"
                onClick={() => setDocumentDate(getTodayIstDate())}
                className="text-[10px] text-[#420f48] hover:underline"
              >
                (Today)
              </button>
            </label>
            <input
              type="text"
              value={documentDate}
              onChange={(e) => setDocumentDate(e.target.value)}
              placeholder="DD-MM-YYYY"
              className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] text-xs font-medium"
            />
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">
              Quote Validity
            </label>
            <select
              value={validFor}
              onChange={(e) => setValidFor(e.target.value)}
              className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] text-xs bg-white cursor-pointer font-medium"
            >
              <option value="15 Days">15 Days</option>
              <option value="30 Days">30 Days</option>
              <option value="45 Days">45 Days</option>
              <option value="60 Days">60 Days</option>
              <option value="Immediate">Immediate Acceptance</option>
            </select>
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">
              Subject / Project Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Living Room Plywood & Hardware"
              className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] text-xs font-medium"
            />
          </div>
        </div>

        {/* Party Row: Consignee & Addresses */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-zinc-100">
          <div>
            <label className="block text-zinc-700 font-semibold mb-1">
              Party / Customer <span className="text-red-500">*</span>
            </label>
            <div className="space-y-1.5">
              <select
                value={selectedPartyId}
                onChange={(e) => handleSelectParty(e.target.value)}
                className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] bg-white cursor-pointer text-xs font-medium"
              >
                <option value="counter">Counter Sales (Walk-in / Cash)</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.gstin ? `(${p.gstin.slice(0, 8)}...)` : ''}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={partyName}
                onChange={(e) => setPartyName(formatPartyName(e.target.value))}
                placeholder="Or enter custom party name..."
                className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] text-xs font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">
              Billing Address
            </label>
            <textarea
              rows={3}
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              placeholder="Client billing address..."
              className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] text-xs resize-none"
            />
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">
              Shipping / Site Address
            </label>
            <textarea
              rows={3}
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder="Delivery / unloading site address..."
              className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] text-xs resize-none"
            />
          </div>
        </div>
      </div>

      {/* 3. Items & Pricing Section (Single Row Table) */}
      <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
        {/* Table Top Header */}
        <div className="p-3 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-bold text-zinc-800 uppercase tracking-wide text-xs">
              Quotation Items &amp; Pricing
            </span>
            <span className="text-[11px] text-zinc-400">
              ({lineItems.length} {lineItems.length === 1 ? 'row' : 'rows'})
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddItemModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-[#420f48] border border-purple-200 rounded text-xs font-semibold cursor-pointer transition-colors"
            >
              <Plus size={12} />
              <span>Quick Add Item</span>
            </button>
            <button
              type="button"
              onClick={handleAddLineItem}
              className="inline-flex items-center gap-1 px-3 py-1 bg-[#420f48] hover:bg-[#52135a] text-white rounded text-xs font-semibold cursor-pointer transition-colors shadow-xs"
            >
              <Plus size={12} />
              <span>Add Row</span>
            </button>
          </div>
        </div>

        {/* Scrollable Single Row Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[1100px]">
            <thead>
              <tr className="bg-[#420f48] text-white font-semibold border-b border-[#521559]">
                <th className="py-2 px-2 text-center w-8">#</th>
                <th className="py-2 px-3 min-w-[200px]">Item Description</th>
                <th className="py-2 px-2 text-center w-20">HSN/SAC</th>
                <th className="py-2 px-3 text-center w-44">Dimensions (L × W)</th>
                <th className="py-2 px-2 text-center w-20">Unit</th>
                <th className="py-2 px-2 text-center w-20">Qty</th>
                <th className="py-2 px-2 text-right w-24">Area (SQF)</th>
                <th className="py-2 px-2 text-right w-28">Rate (₹)</th>
                <th className="py-2 px-2 text-center w-20">Disc %</th>
                <th className="py-2 px-3 text-right w-28">Taxable (₹)</th>
                <th className="py-2 px-2 text-center w-20">GST %</th>
                <th className="py-2 px-3 text-right w-28">Total (₹)</th>
                <th className="py-2 px-1 text-center w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 bg-white">
              {lineItems.map((line, idx) => (
                <tr key={line.id} className="hover:bg-purple-50/30 transition-colors">
                  {/* # */}
                  <td className="py-2 px-2 text-center text-zinc-400 font-mono text-[11px]">
                    {idx + 1}
                  </td>

                  {/* Item Description */}
                  <td className="py-2 px-3">
                    <CatalogItemInput
                      id={`quote-item-${line.id}`}
                      label={`Item on line ${idx + 1}`}
                      catalog={items}
                      required={idx === 0}
                      value={line.itemName}
                      selectedId={line.itemId}
                      nextFocusId={`quote-quantity-${line.id}`}
                      onCommit={(item, _reason, text) => {
                        if (item ? item.id !== line.itemId : Boolean(line.itemId) || text !== line.itemName) {
                          handleItemSelect(line.id, item?.name ?? text ?? '', item);
                        }
                      }}
                      inputClassName="py-1 font-semibold"
                    />
                    {line.conversionNote && (
                      <span className="text-[10px] text-zinc-500 block mt-0.5 font-mono">
                        {line.conversionNote}
                      </span>
                    )}
                  </td>

                  {/* HSN/SAC */}
                  <td className="py-2 px-2 text-center">
                    <input
                      type="text"
                      list="quote-hsn-options"
                      value={line.hsnCode || ''}
                      onChange={(e) => updateLineItem(line.id, { hsnCode: e.target.value })}
                      placeholder="HSN"
                      className="w-full border border-zinc-300 rounded px-1.5 py-1 text-center font-mono text-[11px] focus:outline-none focus:border-[#420f48]"
                    />
                  </td>

                  {/* Dimensions (L × W) */}
                  <td className="py-2 px-2">
                    {line.hasDimensions ? (
                      <div className="flex items-center gap-1 justify-center">
                        <input
                          type="number"
                          step="any"
                          value={line.length || ''}
                          onChange={(e) => updateLineItem(line.id, { length: parseFloat(e.target.value) || 0 })}
                          placeholder="L"
                          className="w-11 border border-zinc-300 rounded px-1 py-1 text-center font-mono focus:outline-none focus:border-[#420f48]"
                        />
                        {line.secondaryUom !== 'IN' && <><span className="text-zinc-400">×</span>
                        <input
                          type="number"
                          step="any"
                          value={line.width || ''}
                          onChange={(e) => updateLineItem(line.id, { width: parseFloat(e.target.value) || 0 })}
                          placeholder="W"
                          className="w-11 border border-zinc-300 rounded px-1 py-1 text-center font-mono focus:outline-none focus:border-[#420f48]"
                        /></>}
                        <select
                          value={line.dimUnit}
                          onChange={(e) => updateLineItem(line.id, { dimUnit: e.target.value as 'ft' | 'inch' })}
                          className="border border-zinc-300 rounded px-1 py-1 text-[10px] font-mono focus:outline-none focus:border-[#420f48] bg-white cursor-pointer"
                        >
                          <option value="ft">ft (′)</option>
                          <option value="inch">in (″)</option>
                        </select>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center">
                        <button
                          type="button"
                          onClick={() => updateLineItem(line.id, { hasDimensions: true, length: 8, width: 4, dimUnit: 'ft' })}
                          className="text-zinc-400 hover:text-[#420f48] hover:border-[#420f48] text-[10.5px] px-2 py-0.5 rounded border border-dashed border-zinc-300 cursor-pointer transition-colors"
                        >
                          + Add Dims
                        </button>
                      </div>
                    )}
                  </td>

                  {/* Unit */}
                  <td className="py-2 px-2 text-center">
                    <select
                      value={line.uom || 'PCS'}
                      onChange={(e) => updateLineItem(line.id, { uom: e.target.value })}
                      className="w-full border border-zinc-300 rounded px-1 py-1 text-xs focus:outline-none focus:border-[#420f48] bg-white text-center font-medium cursor-pointer"
                    >
                      <option value="PCS">PCS</option>
                      <option value="SQF">SQF</option>
                      <option value="BOX">BOX</option>
                      <option value="SHEET">SHEET</option>
                      <option value="NOS">NOS</option>
                      <option value="KGS">KGS</option>
                      <option value="BTL">BTL</option>
                      <option value="PAC">PAC</option>
                      <option value="SET">SET</option>
                      <option value="MTR">MTR</option>
                    </select>
                  </td>

                  {/* Quantity */}
                  <td className="py-2 px-2 text-center">
                    <input
                      type="number"
                      step="any"
                      min="1"
                      inputMode="decimal"
                      required
                      value={line.quantity || ''}
                      id={`quote-quantity-${line.id}`}
                      aria-label={`Quantity on line ${idx + 1}`}
                      onChange={(e) => updateLineItem(line.id, { quantity: parseFloat(e.target.value) || 0 })}
                      className="w-full border border-zinc-300 rounded px-1.5 py-1 text-center font-mono font-bold focus:outline-none focus:border-[#420f48]"
                    />
                  </td>

                  {/* Area (SQF) */}
                  <td className="py-2 px-2 text-right font-mono font-bold text-zinc-800">
                    {line.hasDimensions && line.totalSqft > 0 ? (
                      `${line.totalSqft.toFixed(2)}`
                    ) : (
                      <span className="text-zinc-400 font-normal">—</span>
                    )}
                  </td>

                  {/* Rate (₹) with Type Toggle */}
                  <td className="py-2 px-2 text-right">
                    <div className="flex items-center gap-1 justify-end">
                      <input
                        type="number"
                        step="any"
                        inputMode="decimal"
                        value={line.rate || ''}
                        onChange={(e) => updateLineItem(line.id, { rate: parseFloat(e.target.value) || 0 })}
                        className="w-20 border border-zinc-300 rounded px-1.5 py-1 text-right font-mono font-semibold focus:outline-none focus:border-[#420f48]"
                      />
                      {line.hasDimensions && line.width > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateLineItem(line.id, {
                              rateType: line.rateType === 'per_sqft' ? 'per_unit' : 'per_sqft',
                            })
                          }
                          className="text-[9px] font-mono px-1 py-0.5 rounded border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-600"
                          title="Toggle rate calculation (Per SQF or Per Piece)"
                        >
                          {line.rateType === 'per_sqft' ? '/SQF' : '/PC'}
                        </button>
                      )}
                    </div>
                  </td>

                  {/* Discount % */}
                  <td className="py-2 px-2 text-center">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max="100"
                      value={line.discountPct || ''}
                      onChange={(e) => updateLineItem(line.id, { discountPct: parseFloat(e.target.value) || 0 })}
                      placeholder="0%"
                      className="w-14 border border-zinc-300 rounded px-1 py-1 text-center font-mono focus:outline-none focus:border-[#420f48]"
                    />
                  </td>

                  {/* Taxable (₹) */}
                  <td className="py-2 px-3 text-right font-mono font-bold text-zinc-800">
                    ₹{line.taxableValue.toFixed(2)}
                  </td>

                  {/* GST % */}
                  <td className="py-2 px-2 text-center">
                    <select
                      value={line.gstRate}
                      onChange={(e) => updateLineItem(line.id, { gstRate: parseFloat(e.target.value) || 0 })}
                      className="w-full border border-zinc-300 rounded px-1 py-1 text-[11px] font-mono focus:outline-none focus:border-[#420f48] bg-white cursor-pointer"
                    >
                      <option value="18">18%</option>
                      <option value="12">12%</option>
                      <option value="28">28%</option>
                      <option value="5">5%</option>
                      <option value="0">0%</option>
                    </select>
                  </td>

                  {/* Total Amount (₹) */}
                  <td className="py-2 px-3 text-right font-mono font-bold text-[#420f48]">
                    ₹{line.total.toFixed(2)}
                  </td>

                  {/* Remove */}
                  <td className="py-2 px-1 text-center">
                    {lineItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveLineItem(line.id)}
                        className="text-zinc-400 hover:text-red-600 p-1 cursor-pointer transition-colors"
                        title="Remove row"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>

            {/* Table Totals Row */}
            <tfoot className="bg-zinc-50 border-t-2 border-zinc-300 font-bold text-zinc-800">
              <tr>
                <td colSpan={5} className="py-2.5 px-3 text-right uppercase text-[11px]">
                  Total Quantity &amp; Area:
                </td>
                <td className="py-2.5 px-2 text-center font-mono font-bold text-[#420f48]">
                  {totalQuantity}
                </td>
                <td className="py-2.5 px-2 text-right font-mono font-bold text-[#420f48]">
                  {totalSqftSum > 0 ? `${totalSqftSum.toFixed(2)}` : '—'}
                </td>
                <td colSpan={2} className="py-2.5 px-2 text-right uppercase text-[11px]">
                  Taxable Value:
                </td>
                <td className="py-2.5 px-3 text-right font-mono font-bold text-zinc-900">
                  ₹{subtotalTaxable.toFixed(2)}
                </td>
                <td className="py-2.5 px-2 text-center text-[10px] text-zinc-500">
                  Total Tax:
                </td>
                <td className="py-2.5 px-3 text-right font-mono font-bold text-[#420f48]">
                  ₹{finalGrandTotal.toFixed(2)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Datalists */}
        <datalist id="quote-hsn-options">
          {COMMON_HSN_CODES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} - {c.description} ({c.gstRate}%)
            </option>
          ))}
        </datalist>
      </div>

      {/* 4. Bottom Summary, Terms & Signatures */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Terms & Conditions & Bank Details */}
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-white p-3.5 rounded-md border border-zinc-200 shadow-xs space-y-2">
            <span className="font-bold text-zinc-800 text-xs uppercase tracking-wide block">
              Quotation Terms &amp; Conditions:
            </span>
            <textarea
              rows={4}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              className="w-full border border-zinc-300 rounded p-2 text-xs text-zinc-700 focus:outline-none focus:border-[#420f48] leading-relaxed resize-none"
            />
          </div>

          <div className="bg-purple-50/50 p-3 rounded-md border border-purple-200 text-purple-900 text-[11.5px] leading-relaxed flex items-center justify-between">
            <div>
              <strong>💡 Advance / Order Confirmation:</strong> Once client confirms this quotation, you can convert it into an invoice with 1 click using the <strong>&ldquo;Convert to Sale Bill&rdquo;</strong> button above!
            </div>
          </div>
        </div>

        {/* Right: Calculations Summary Card */}
        <div className="lg:col-span-5 bg-white p-4 rounded-md border border-zinc-200 shadow-xs space-y-2.5">
          <span className="font-bold text-zinc-800 text-xs uppercase tracking-wide block border-b border-zinc-100 pb-1.5">
            Calculation Summary
          </span>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-zinc-600">
              <span>Taxable Amount</span>
              <span className="font-mono font-medium">₹{subtotalTaxable.toFixed(2)}</span>
            </div>

            {totalIgst > 0 ? (
              <div className="flex justify-between text-zinc-600">
                <span>Integrated GST (IGST)</span>
                <span className="font-mono font-medium">₹{totalIgst.toFixed(2)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between text-zinc-600">
                  <span>Central GST (CGST)</span>
                  <span className="font-mono font-medium">₹{totalCgst.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>State GST (SGST)</span>
                  <span className="font-mono font-medium">₹{totalSgst.toFixed(2)}</span>
                </div>
              </>
            )}

            <div className="flex justify-between text-zinc-600 items-center">
              <span>Round Off</span>
              <input
                type="number"
                step="any"
                value={roundOff || ''}
                onChange={(e) => setRoundOff(parseFloat(e.target.value) || 0)}
                placeholder="0.00"
                className="w-20 border border-zinc-300 rounded px-1.5 py-0.5 text-right font-mono text-xs focus:outline-none focus:border-[#420f48]"
              />
            </div>

            <div className="pt-2 border-t border-zinc-200 flex justify-between items-center text-sm font-bold text-zinc-900">
              <span className="text-zinc-800">Quotation Total:</span>
              <span className="font-mono text-base text-[#420f48]">
                ₹{finalGrandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <p className="text-[10px] text-zinc-500 italic pt-1">
              {numberToWords(finalGrandTotal)}
            </p>
          </div>
        </div>
      </div>

      {/* 5. Fixed Bottom Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-zinc-200 p-3 shadow-lg z-30 flex items-center justify-between max-w-7xl mx-auto rounded-t-lg">
        <Link
          href="/company/income-estimate-quote"
          className="px-4 py-2 text-zinc-600 hover:bg-zinc-100 rounded border border-zinc-300 font-medium text-xs transition-colors cursor-pointer"
        >
          Cancel
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('new')}
            className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 border border-zinc-300 rounded font-semibold text-xs transition-colors cursor-pointer"
          >
            Save &amp; New
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('print')}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded font-semibold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Printer size={13} />
            <span>Save &amp; Print</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('list')}
            className="px-6 py-2 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <CheckCircle2 size={14} />
            <span>{saving ? 'Saving...' : 'Save Estimate'}</span>
          </button>
        </div>
      </div>

      {/* 6. Professional Black & White / Corporate Printable Preview Modal */}
      {showPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-4xl overflow-hidden my-6 border border-zinc-300">
            {/* Header */}
            <div className="px-5 py-3 bg-[#420f48] text-white flex items-center justify-between print:hidden">
              <div className="flex items-center gap-2">
                <Printer size={16} />
                <h3 className="font-bold text-sm tracking-wide">
                  Print Estimate / Quotation Preview ({documentNumber})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1 bg-white hover:bg-zinc-100 text-[#420f48] rounded text-xs font-bold cursor-pointer transition-colors flex items-center gap-1"
                >
                  <Printer size={12} />
                  <span>Print Document</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPreview(false)}
                  className="text-white/80 hover:text-white cursor-pointer p-1"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Document Body (Printable Black & White Standard Template) */}
            <div className="p-4 sm:p-6 print:p-0 bg-white">
              <div className="border-[1.5px] border-black bg-white text-black font-sans text-[11px] leading-tight print-estimate-container">
                {/* 1. Centered Title */}
                <div className="text-center py-1.5 border-b-[1.5px] border-black font-extrabold text-[13px] tracking-widest uppercase bg-zinc-50/80">
                  ESTIMATE &nbsp;/&nbsp; PRICE QUOTATION
                </div>

                {/* 2. Header Meta */}
                <div className="grid grid-cols-12 border-b border-black">
                  {/* Left: Supplier Details */}
                  <div className="col-span-7 border-r border-black p-2.5 space-y-1">
                    <h2 className="text-[14px] font-black uppercase tracking-wide">
                      Shri Sharda Traders
                    </h2>
                    <p className="text-[9.5px] text-zinc-700 font-medium">
                      Wholesale &amp; Retail: Commercial &amp; Marine Plywood, Flush Doors, Laminates, Veneers, Adhesives &amp; Hardware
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

                  {/* Right: Quotation Metadata */}
                  <div className="col-span-5 p-2.5 space-y-1 bg-zinc-50/40 font-mono text-[10.5px]">
                    <div className="flex justify-between">
                      <span className="font-bold font-sans">Quotation No:</span>
                      <span className="font-bold text-xs">{documentNumber}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-bold font-sans">Quote Date:</span>
                      <span>{documentDate}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-bold font-sans">Time (IST):</span>
                      <span>{currentTimeStr}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-700 font-sans">Validity:</span>
                      <span className="font-bold">{validFor}</span>
                    </div>
                    {title && (
                      <div className="flex justify-between text-[10px]">
                        <span className="text-zinc-700 font-sans">Subject:</span>
                        <span className="font-medium truncate max-w-[140px]">{title}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Client Details (Consignee / Delivery site section removed) */}
                <div className="border-b border-black p-2.5 space-y-0.5">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-600 block">
                    Quotation Prepared For:
                  </span>
                  <p className="font-bold text-[12px] uppercase">{partyName}</p>
                  <p className="text-[10px] whitespace-pre-line text-zinc-800">
                    {billingAddress || 'Local Client Site / Store'}
                  </p>
                  {partyGstin && (
                    <p className="text-[9.5px] font-mono">
                      <span className="font-sans font-semibold">GSTIN:</span> {partyGstin}
                    </p>
                  )}
                  <p className="text-[9.5px]">
                    <span className="font-semibold">State:</span> 27-Maharashtra (Code: 27)
                  </p>
                </div>

                {/* 4. Rectangular Items Table */}
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[10px]">
                    <thead>
                      <tr className="bg-zinc-100 font-bold border-b border-black">
                        <th className="py-1.5 px-2 border-r border-black w-8 text-center">Sr.</th>
                        <th className="py-1.5 px-3 border-r border-black">Item Description / Goods</th>
                        <th className="py-1.5 px-2 border-r border-black text-center w-16">HSN/SAC</th>
                        <th className="py-1.5 px-2 border-r border-black text-center w-28">Size / Dimensions</th>
                        <th className="py-1.5 px-2 border-r border-black text-right w-16">Quantity</th>
                        <th className="py-1.5 px-2 border-r border-black text-right w-20">Area (SQF)</th>
                        <th className="py-1.5 px-2 border-r border-black text-right w-20">Rate (₹)</th>
                        <th className="py-1.5 px-2 border-r border-black text-center w-14">Disc</th>
                        <th className="py-1.5 px-2 border-r border-black text-right w-20">Taxable (₹)</th>
                        <th className="py-1.5 px-1.5 border-r border-black text-center w-12">GST %</th>
                        <th className="py-1.5 px-2 text-right w-24">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {validItems.map((line, idx) => {
                        const hasDims = Boolean(line.hasDimensions && line.length && line.width);
                        const dimStr = hasDims
                          ? `${line.length}${line.dimUnit === 'inch' ? '″' : '′'} × ${line.width}${line.dimUnit === 'inch' ? '″' : '′'}`
                          : '—';
                        return (
                          <tr key={line.id} className="border-b border-black">
                            <td className="py-1.5 px-2 text-center border-r border-black font-medium">
                              {idx + 1}
                            </td>
                            <td className="py-1.5 px-3 border-r border-black">
                              <span className="font-bold uppercase text-[10.5px] block">
                                {getPrintedItemName(line)}
                              </span>
                              {line.conversionNote && (
                                <span className="text-[8.5px] text-zinc-600 block">
                                  {line.conversionNote}
                                </span>
                              )}
                            </td>
                            <td className="py-1.5 px-2 text-center border-r border-black font-mono text-[9.5px]">
                              {line.hsnCode || '—'}
                            </td>
                            <td className="py-1.5 px-2 text-center border-r border-black font-mono">
                              {dimStr}
                            </td>
                            <td className="py-1.5 px-2 text-right border-r border-black font-mono font-bold">
                              {line.quantity} {line.uom || ''}
                            </td>
                            <td className="py-1.5 px-2 text-right border-r border-black font-mono">
                              {line.hasDimensions && line.totalSqft ? `${line.totalSqft.toFixed(2)}` : '—'}
                            </td>
                            <td className="py-1.5 px-2 text-right border-r border-black font-mono">
                              {line.rate.toFixed(2)}
                            </td>
                            <td className="py-1.5 px-2 text-center border-r border-black font-mono text-[9px]">
                              {line.discountPct > 0 ? `${line.discountPct}%` : '—'}
                            </td>
                            <td className="py-1.5 px-2 text-right border-r border-black font-mono font-semibold">
                              {line.taxableValue.toFixed(2)}
                            </td>
                            <td className="py-1.5 px-1.5 text-center border-r border-black font-mono text-[9px]">
                              {line.gstRate}%
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono font-bold">
                              {line.total.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}

                      {/* Filler rows */}
                      {validItems.length < 6 &&
                        Array.from({ length: 6 - validItems.length }).map((_, fIdx) => (
                          <tr
                            key={`filler-${fIdx}`}
                            className="border-b border-black/40 h-6 text-transparent select-none"
                          >
                            <td className="border-r border-black/40 text-center">{validItems.length + fIdx + 1}</td>
                            <td className="border-r border-black/40 px-3">&nbsp;</td>
                            <td className="border-r border-black/40">&nbsp;</td>
                            <td className="border-r border-black/40">&nbsp;</td>
                            <td className="border-r border-black/40">&nbsp;</td>
                            <td className="border-r border-black/40">&nbsp;</td>
                            <td className="border-r border-black/40">&nbsp;</td>
                            <td className="border-r border-black/40">&nbsp;</td>
                            <td className="border-r border-black/40">&nbsp;</td>
                            <td className="border-r border-black/40">&nbsp;</td>
                            <td>&nbsp;</td>
                          </tr>
                        ))}
                    </tbody>
                    {/* Totals Row */}
                    <tfoot>
                      <tr className="bg-zinc-100 font-bold border-b border-black">
                        <td colSpan={4} className="py-1 px-3 text-right border-r border-black uppercase text-[9.5px]">
                          Total Quantity &amp; Area:
                        </td>
                        <td className="py-1 px-2 text-right border-r border-black font-mono">
                          {totalQuantity}
                        </td>
                        <td className="py-1 px-2 text-right border-r border-black font-mono">
                          {totalSqftSum > 0 ? `${totalSqftSum.toFixed(2)} SQF` : '—'}
                        </td>
                        <td colSpan={2} className="py-1 px-2 text-right border-r border-black uppercase text-[9.5px]">
                          Taxable:
                        </td>
                        <td className="py-1 px-2 text-right border-r border-black font-mono">
                          ₹{subtotalTaxable.toFixed(2)}
                        </td>
                        <td className="py-1 px-1.5 text-center border-r border-black text-[9px]">
                          Total:
                        </td>
                        <td className="py-1 px-2 text-right font-mono font-black text-[11px]">
                          ₹{finalGrandTotal.toFixed(2)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* 5. Bank Details & Terms & Authorized Sign */}
                <div className="grid grid-cols-12">
                  {/* Left: Bank Details & Terms */}
                  <div className="col-span-8 border-r border-black p-2.5 space-y-1.5 text-[9.5px]">
                    <div>
                      <span className="font-bold uppercase tracking-wider block text-zinc-700">
                        Bank Details (For Advance / RTGS / NEFT):
                      </span>
                      <p className="font-mono text-[9px] text-zinc-800">
                        Bank: <strong>HDFC Bank Ltd.</strong> &nbsp;|&nbsp; A/c No: <strong>50200012345678</strong><br />
                        IFSC Code: <strong>HDFC0001234</strong> &nbsp;|&nbsp; Branch: Nandurbar Main Branch
                      </p>
                    </div>

                    <div>
                      <span className="font-bold uppercase tracking-wider block text-zinc-700">
                        Quotation Terms &amp; Conditions:
                      </span>
                      <p className="text-[9px] whitespace-pre-line text-zinc-700">
                        {terms}
                      </p>
                    </div>
                  </div>

                  {/* Right: Authorized Signatory */}
                  <div className="col-span-4 p-2.5 flex flex-col justify-between text-right bg-zinc-50/20">
                    <div>
                      <span className="text-[9px] font-bold uppercase text-zinc-600 block">
                        For SHRI SHARDA TRADERS
                      </span>
                    </div>
                    <div className="pt-8">
                      <span className="border-t border-black pt-1 font-bold text-[9.5px] uppercase block">
                        Authorized Signatory
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. Quick Add Item Modal */}
      {showAddItemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-4 py-3 bg-[#420f48] text-white flex items-center justify-between">
              <span className="font-bold text-xs uppercase tracking-wide">
                Quick Add Master Item
              </span>
              <button
                type="button"
                onClick={() => setShowAddItemModal(false)}
                className="text-white/80 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <div className="max-h-[75dvh] overflow-y-auto p-4">
            <ChallanQuickItemForm
              name=""
              unit="PCS"
              hsn=""
              onCancel={() => setShowAddItemModal(false)}
              onChoose={(created) => {
                const item: ItemOption = { ...created, primaryUom: created.primaryUom ? { name: created.primaryUom.name, uqc: created.primaryUom.uqc ?? undefined } : null };
                setItems(previous => [...previous.filter(entry => entry.id !== item.id), item]);
                setShowAddItemModal(false);
                const empty = lineItems.find(line => !line.itemName.trim());
                if (empty) handleItemSelect(empty.id, item.name, item);
              }}
            />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
