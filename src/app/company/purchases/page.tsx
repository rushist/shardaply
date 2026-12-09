'use client';

import React, { useState, useEffect } from 'react';
import {
  Search,
  Plus,
  FileSpreadsheet,
  Download,
  Calendar,
  X,
  Trash2,
  Eye,
  FileText,
  Printer,
  ChevronDown,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { getPrintedItemName } from '@/lib/hsn';
import { getFixedUnitFactor, getConvertedLineAmount, getUnitConversionLabel, roundConvertedQuantity } from '@/lib/unitConversions';
import { getPurchaseItemUnitDefaults } from '@/lib/purchaseUnits';
import CatalogItemInput from '@/components/CatalogItemInput';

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

// Convert numeric amount into Indian Currency Words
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

interface PurchaseInvoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  supplierName: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  invoiceAmount: number;
  dueAmount: number;
  paymentStatus: string;
  itemsJson?: string | null;
  createdAt?: string;
}

interface PurchaseLineItem {
  id: string;
  itemId: string;
  itemName: string;
  dimUnit: 'ft' | 'inch';
  length: number;
  width: number;
  uom: string;
  secondaryUom: string;
  sqftPerUnit: number;
  quantity: number;
  totalSqft: number;
  ratePerSqft: number;
  unitPrice: number;
  priceOfQuantity: number;
  gstRate: number;
  discountType: 'percentage' | 'amount';
  discountValue: number;
  discountAmount: number;
  total: number;
  conversionNote?: string;
}

const emptyLineItem = (): PurchaseLineItem => ({
  id: Math.random().toString(),
  itemId: '',
  itemName: '',
  dimUnit: 'ft',
  length: 8,
  width: 4,
  uom: 'PCS',
  secondaryUom: 'SQF',
  sqftPerUnit: 32,
  quantity: 1,
  totalSqft: 32,
  ratePerSqft: 0,
  unitPrice: 0,
  priceOfQuantity: 0,
  gstRate: 18,
  discountType: 'percentage',
  discountValue: 0,
  discountAmount: 0,
  total: 0,
  conversionNote: '1 PCS = 32 SQF',
});

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState<PurchaseInvoice[]>([]);
  const [availableItems, setAvailableItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [billPreviewPurchase, setBillPreviewPurchase] = useState<PurchaseInvoice | null>(null);

  // Form State
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [supplierName, setSupplierName] = useState('General Supplier');
  const [paymentStatus, setPaymentStatus] = useState('Unpaid');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [upiId, setUpiId] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [roundOff, setRoundOff] = useState<number>(0);

  // Line Items
  const [lineItems, setLineItems] = useState<PurchaseLineItem[]>([emptyLineItem()]);

  const fetchPurchases = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/purchases');
      if (res.ok) {
        const data = await res.json();
        setPurchases(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchItems = async () => {
    try {
      const res = await fetch('/api/items');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setAvailableItems(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchPurchases();
    fetchItems();
    initNewInvoice();
  }, []);

  const initNewInvoice = () => {
    setInvoiceNumber(`PUR-${Date.now().toString().slice(-5)}`);
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    setInvoiceDate(`${dd}-${mm}-${yyyy}`);
    setSupplierName('General Supplier');
    setPaymentStatus('Unpaid');
    setPaymentMode('Cash');
    setUpiId('');
    setTransactionId('');
    setPaidAmount(0);
    setRoundOff(0);
    setLineItems([emptyLineItem()]);
  };

  // Live item select
  const handleItemSelect = (index: number, itemId: string) => {
    const item = availableItems.find((i) => i.id === itemId);
    const updated = [...lineItems];
    if (item) {
      const qty = updated[index].quantity > 0 ? updated[index].quantity : 1;
      const defaults = getPurchaseItemUnitDefaults(item, qty);
      const gst = item.isGstApplicable ? Number(item.gstRate || 18) : 0;
      const total = roundConvertedQuantity(defaults.priceOfQuantity + defaults.priceOfQuantity * gst / 100, 2);

      updated[index] = {
        ...updated[index],
        ...defaults,
        itemId: item.id,
        itemName: item.name,
        quantity: qty,
        gstRate: gst,
        total,
      };

      // Auto-add next row: when an item is selected, if this is the last row or all subsequent rows are filled, append a new empty row
      const isLastRow = index === updated.length - 1;
      const hasTrailingEmpty = updated.slice(index + 1).some((r) => !r.itemId);
      if (isLastRow || !hasTrailingEmpty) {
        updated.push(emptyLineItem());
      }
    } else {
      updated[index] = {
        ...updated[index],
        itemId: '',
        itemName: '',
      };
    }
    setLineItems(updated);
  };

  // Live calculation on row update
  const updateLineField = (index: number, field: keyof PurchaseLineItem, value: any) => {
    const updated = [...lineItems];
    const item = { ...updated[index], [field]: value };
    const qty = Number(item.quantity) || 0;
    const hasSec = Boolean(item.secondaryUom);

    if (hasSec) {
      const isDoor = item.dimUnit === 'inch' || (item.itemName || '').toLowerCase().includes('door');
      const fixedFactor = getFixedUnitFactor(item.uom, item.secondaryUom);

      if (item.secondaryUom === 'SQF' && (field === 'length' || field === 'width' || field === 'dimUnit')) {
        const length = Number(item.length) > 0 ? Number(item.length) : 1;
        const width = Number(item.width) > 0 ? Number(item.width) : 1;

        if (isDoor) {
          item.sqftPerUnit = parseFloat(((length * width) / 144).toFixed(2));
          item.conversionNote = `1 ${item.uom} (${length}″×${width}″ ÷ 144) = ${item.sqftPerUnit.toFixed(2)} ${item.secondaryUom}`;
        } else {
          item.sqftPerUnit = parseFloat((length * width).toFixed(2));
          item.conversionNote = `1 ${item.uom} = ${item.sqftPerUnit.toFixed(2)} ${item.secondaryUom}`;
        }
      } else if (field === 'sqftPerUnit') {
        item.sqftPerUnit = fixedFactor ?? (Number(value) > 0 ? Number(value) : 1);
        item.conversionNote = getUnitConversionLabel(item.uom, item.secondaryUom, item.sqftPerUnit);
      }

      const factor = fixedFactor ?? (Number(item.sqftPerUnit) > 0 ? Number(item.sqftPerUnit) : 1);
      item.sqftPerUnit = factor;
      if (fixedFactor !== undefined) item.conversionNote = getUnitConversionLabel(item.uom, item.secondaryUom, factor);
      item.totalSqft = roundConvertedQuantity(qty * factor, 2);

      // Dual UOM two-way live calculation:
      if (
        field === 'ratePerSqft' ||
        field === 'length' ||
        field === 'width' ||
        field === 'sqftPerUnit' ||
        field === 'dimUnit'
      ) {
        // Entering Rate per Sq.Ft -> updates Piece / Unit Price
        const rateSec = Number(item.ratePerSqft) || 0;
        item.unitPrice = parseFloat((factor * rateSec).toFixed(2));
      } else if (field === 'unitPrice') {
        // Entering Piece / Unit Price -> updates Rate per Sq.Ft
        const uPrice = Number(item.unitPrice) || 0;
        item.ratePerSqft = factor > 0 ? parseFloat((uPrice / factor).toFixed(2)) : uPrice;
      }
    } else {
      item.sqftPerUnit = 0;
      item.totalSqft = 0;
      item.ratePerSqft = 0;
    }

    const price = Number(item.unitPrice) || 0;
    const priceOfQty = getConvertedLineAmount(qty, price, item.uom, item.secondaryUom, Number(item.ratePerSqft) || 0, 2);
    item.priceOfQuantity = priceOfQty;

    const discVal = Number(item.discountValue) || 0;
    const gstRate = Number(item.gstRate) || 0;
    const discAmt =
      item.discountType === 'percentage'
        ? parseFloat(((priceOfQty * discVal) / 100).toFixed(2))
        : discVal;
    item.discountAmount = discAmt;

    const baseAmount = Math.max(0, priceOfQty - discAmt);
    const gstAmount = (baseAmount * gstRate) / 100;
    item.total = parseFloat((baseAmount + gstAmount).toFixed(2));

    updated[index] = item;
    setLineItems(updated);
  };

  const applySizePreset = (index: number, l: number, w: number, isDoor = false) => {
    const updated = [...lineItems];
    const item = { ...updated[index], length: l, width: w };
    if (!item.secondaryUom) return;

    const sqftPerUnit = isDoor
      ? parseFloat(((l * w) / 144).toFixed(2))
      : parseFloat((l * w).toFixed(2));

    item.sqftPerUnit = sqftPerUnit;
    item.totalSqft = parseFloat(((Number(item.quantity) || 1) * sqftPerUnit).toFixed(2));
    item.conversionNote = isDoor
      ? `1 ${item.uom} (${l}″×${w}″ ÷ 144) = ${sqftPerUnit.toFixed(2)} ${item.secondaryUom}`
      : `1 ${item.uom} = ${sqftPerUnit.toFixed(2)} ${item.secondaryUom}`;

    // Recalculate Unit Price if Rate per Sq.Ft is present
    if (Number(item.ratePerSqft) > 0) {
      item.unitPrice = parseFloat((sqftPerUnit * Number(item.ratePerSqft)).toFixed(2));
    } else if (Number(item.unitPrice) > 0) {
      item.ratePerSqft = parseFloat((Number(item.unitPrice) / sqftPerUnit).toFixed(2));
    }

    const qty = Number(item.quantity) || 1;
    const priceOfQty = parseFloat((qty * (Number(item.unitPrice) || 0)).toFixed(2));
    item.priceOfQuantity = priceOfQty;
    const gstRate = Number(item.gstRate) || 0;
    item.total = parseFloat((priceOfQty + (priceOfQty * gstRate) / 100).toFixed(2));

    updated[index] = item;
    setLineItems(updated);
  };

  const addLineItem = () => {
    setLineItems([...lineItems, emptyLineItem()]);
  };

  const removeLineItem = (index: number) => {
    if (lineItems.length === 1) {
      setLineItems([emptyLineItem()]);
      return;
    }
    setLineItems(lineItems.filter((_, idx) => idx !== index));
  };

  // Totals
  const totalTaxable = lineItems.reduce((acc, i) => acc + (i.priceOfQuantity - i.discountAmount || 0), 0);
  const totalGst = lineItems.reduce((acc, i) => {
    const base = Math.max(0, i.priceOfQuantity - i.discountAmount);
    return acc + (base * (i.gstRate || 0)) / 100;
  }, 0);
  const cgst = parseFloat((totalGst / 2).toFixed(2));
  const sgst = parseFloat((totalGst / 2).toFixed(2));
  const rawInvoiceAmount = totalTaxable + cgst + sgst + roundOff;
  const invoiceAmount = parseFloat(rawInvoiceAmount.toFixed(2));
  const dueAmount = paymentStatus === 'Paid' ? 0 : Math.max(0, parseFloat((invoiceAmount - (paidAmount || 0)).toFixed(2)));

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierName.trim()) {
      alert('Supplier name is required');
      return;
    }

    const payload = {
      invoiceNumber,
      invoiceDate,
      supplierName,
      taxableValue: totalTaxable,
      cgst,
      sgst,
      igst: 0,
      roundOff,
      invoiceAmount,
      dueAmount,
      paymentStatus,
      itemsJson: JSON.stringify({
        items: lineItems,
        paymentMode,
        upiId,
        transactionId,
        paidAmount,
      }),
    };

    try {
      const res = await fetch('/api/purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setShowModal(false);
        initNewInvoice();
        fetchPurchases();
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to save purchase bill');
      }
    } catch (err) {
      console.error(err);
      alert('Error saving purchase bill');
    }
  };

  const handleDeletePurchase = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this purchase bill?')) return;
    try {
      const res = await fetch(`/api/purchases/${id}`, { method: 'DELETE' });
      if (res.ok) {
        fetchPurchases();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleExportExcel = () => {
    if (purchases.length === 0) {
      alert('No purchase invoices to export');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(purchases);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Purchases');
    XLSX.writeFile(wb, `Purchases_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const filteredPurchases = purchases.filter(
    (p) =>
      p.invoiceNumber.toLowerCase().includes(search.toLowerCase()) ||
      p.supplierName.toLowerCase().includes(search.toLowerCase())
  );

  const grandTotalSum = filteredPurchases.reduce((acc, p) => acc + (p.invoiceAmount || 0), 0);
  const grandTotalTaxable = filteredPurchases.reduce((acc, p) => acc + (p.taxableValue || 0), 0);
  const grandTotalDue = filteredPurchases.reduce((acc, p) => acc + (p.dueAmount || 0), 0);

  return (
    <div className={`p-4 space-y-3 ${billPreviewPurchase ? 'print:hidden' : ''}`}>
      {/* Top Bar */}
      <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-bold text-zinc-800">Purchases (Inward Invoices)</h2>
          <span className="px-2 py-0.5 bg-purple-50 text-[#420f48] rounded text-[11px] font-semibold border border-purple-200">
            {filteredPurchases.length} Invoices
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              initNewInvoice();
              setShowModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded text-xs font-semibold shadow-xs cursor-pointer transition-colors"
          >
            <Plus size={13} />
            <span>Create Purchase Bill</span>
          </button>
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold shadow-xs cursor-pointer transition-colors"
          >
            <FileSpreadsheet size={13} />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs">
          <span className="text-[11px] text-zinc-500 font-medium">Total Taxable Purchase</span>
          <h3 className="text-sm font-bold text-zinc-800 font-mono">₹{grandTotalTaxable.toFixed(2)}</h3>
        </div>
        <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs">
          <span className="text-[11px] text-zinc-500 font-medium">Total Bill Amount</span>
          <h3 className="text-sm font-bold text-[#420f48] font-mono">₹{grandTotalSum.toFixed(2)}</h3>
        </div>
        <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs">
          <span className="text-[11px] text-zinc-500 font-medium">Payable Due to Suppliers</span>
          <h3 className="text-sm font-bold text-rose-600 font-mono">₹{grandTotalDue.toFixed(2)}</h3>
        </div>
      </div>

      {/* Filter Row */}
      <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between text-xs">
        <div className="relative flex-1 max-w-sm">
          <Search size={13} className="absolute left-2.5 top-2.5 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice number, supplier name..."
            className="w-full pl-8 pr-3 py-1.5 border border-zinc-200 rounded text-xs focus:outline-none focus:border-[#420f48]"
          />
        </div>
      </div>

      {/* Purchases List Table */}
      <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-purple-50/60 border-b border-purple-100 text-zinc-700 font-semibold">
                <th className="p-2.5 w-12 text-center">Sr.</th>
                <th className="p-2.5">Bill / Inv No</th>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Supplier Name</th>
                <th className="p-2.5 text-right">Taxable Value</th>
                <th className="p-2.5 text-right">CGST</th>
                <th className="p-2.5 text-right">SGST</th>
                <th className="p-2.5 text-right font-bold text-[#420f48]">Invoice Amount</th>
                <th className="p-2.5 text-right">Due Amount</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center w-20">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-600">
              {loading ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-zinc-400">
                    Loading purchase records...
                  </td>
                </tr>
              ) : filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-zinc-400">
                    No purchase bills recorded yet. Click "Create Purchase Bill" to add one.
                  </td>
                </tr>
              ) : (
                filteredPurchases.map((p, idx) => (
                  <tr
                    key={p.id}
                    onClick={() => setBillPreviewPurchase(p)}
                    className="hover:bg-purple-50/30 transition-colors cursor-pointer"
                  >
                    <td className="p-2.5 text-center text-zinc-400">{idx + 1}</td>
                    <td className="p-2.5 font-mono font-medium text-zinc-800">{p.invoiceNumber}</td>
                    <td className="p-2.5">{p.invoiceDate}</td>
                    <td className="p-2.5 font-medium text-zinc-800">{p.supplierName}</td>
                    <td className="p-2.5 text-right font-mono">₹{p.taxableValue.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono">₹{p.cgst.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono">₹{p.sgst.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-zinc-900 bg-purple-50/20">
                      ₹{p.invoiceAmount.toFixed(2)}
                    </td>
                    <td className="p-2.5 text-right font-mono text-rose-600 font-medium">
                      ₹{p.dueAmount.toFixed(2)}
                    </td>
                    <td className="p-2.5 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          p.paymentStatus === 'Paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : p.paymentStatus === 'Partially Paid'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {p.paymentStatus}
                      </span>
                    </td>
                    <td className="p-2.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBillPreviewPurchase(p);
                          }}
                          title="View / Print Bill"
                          className="p-1 text-zinc-500 hover:text-[#420f48] hover:bg-zinc-100 rounded"
                        >
                          <Eye size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeletePurchase(p.id, e)}
                          title="Delete Bill"
                          className="p-1 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredPurchases.length > 0 && (
              <tfoot className="bg-purple-100/60 font-bold text-zinc-900 border-t-2 border-purple-300">
                <tr>
                  <td colSpan={7} className="p-2.5 text-right uppercase text-[11px]">
                    Total Purchases:
                  </td>
                  <td className="p-2.5 text-right font-mono text-[#420f48] text-xs">
                    ₹{grandTotalSum.toFixed(2)}
                  </td>
                  <td className="p-2.5 text-right font-mono text-rose-600 text-xs">
                    ₹{grandTotalDue.toFixed(2)}
                  </td>
                  <td colSpan={2}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Comprehensive Create Purchase Bill Modal with Bidirectional Dual-UOM Sq.Ft Calculation */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-5xl overflow-hidden my-4">
            {/* Header */}
            <div className="px-5 py-3 bg-[#420f48] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText size={16} />
                <h3 className="font-bold text-xs uppercase tracking-wider">
                  New Purchase Inward Bill (Dual UOM Calculation)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Bill Form */}
            <form onSubmit={handleCreatePurchase} className="p-5 space-y-4 text-xs">
              {/* Supplier & Invoice Metadata Card */}
              <div className="p-3.5 bg-zinc-50 border border-zinc-200 rounded-md grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-zinc-700 font-semibold mb-1">
                    Invoice / Bill No <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="w-full border border-zinc-300 rounded px-2.5 py-1.5 font-mono font-medium focus:outline-none focus:border-[#420f48] bg-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-700 font-semibold mb-1">
                    Bill Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="w-full border border-zinc-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-[#420f48] bg-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-700 font-semibold mb-1">
                    Supplier Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="Enter supplier / vendor name"
                    className="w-full border border-zinc-300 rounded px-2.5 py-1.5 font-medium focus:outline-none focus:border-[#420f48] bg-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-700 font-semibold mb-1">Payment Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value)}
                    className="w-full border border-zinc-300 rounded px-2.5 py-1.5 font-medium focus:outline-none focus:border-[#420f48] bg-white"
                  >
                    <option value="Unpaid">Unpaid</option>
                    <option value="Paid">Paid</option>
                    <option value="Partially Paid">Partially Paid</option>
                  </select>
                </div>

                {/* Additional Payment Fields if Paid / Partially Paid */}
                {paymentStatus !== 'Unpaid' && (
                  <>
                    <div>
                      <label className="block text-zinc-700 font-semibold mb-1">Payment Mode</label>
                      <select
                        value={paymentMode}
                        onChange={(e) => setPaymentMode(e.target.value)}
                        className="w-full border border-zinc-300 rounded px-2.5 py-1.5 bg-white"
                      >
                        <option value="Cash">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="Bank Transfer">Bank Transfer (NEFT/RTGS)</option>
                        <option value="Cheque">Cheque</option>
                      </select>
                    </div>
                    {paymentStatus === 'Partially Paid' && (
                      <div>
                        <label className="block text-zinc-700 font-semibold mb-1">Amount Paid (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={paidAmount || ''}
                          onChange={(e) => setPaidAmount(parseFloat(e.target.value) || 0)}
                          placeholder="0.00"
                          className="w-full border border-zinc-300 rounded px-2.5 py-1.5 bg-white font-mono"
                        />
                      </div>
                    )}
                    {paymentMode === 'UPI' && (
                      <div>
                        <label className="block text-zinc-700 font-semibold mb-1">UPI ID</label>
                        <input
                          type="text"
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          placeholder="supplier@okaxis"
                          className="w-full border border-zinc-300 rounded px-2.5 py-1.5 bg-white font-mono"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-zinc-700 font-semibold mb-1">Txn / Ref / Cheque No.</label>
                      <input
                        type="text"
                        value={transactionId}
                        onChange={(e) => setTransactionId(e.target.value)}
                        placeholder="UTR / Cheque No"
                        className="w-full border border-zinc-300 rounded px-2.5 py-1.5 bg-white font-mono"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Items Section with Live Bidirectional Sq.Ft & Rate Calculator */}
              <div className="border border-zinc-200 rounded-md overflow-hidden">
                <div className="px-3.5 py-2 bg-purple-50/80 border-b border-purple-100 flex items-center justify-between">
                  <span className="font-bold text-xs text-[#420f48] uppercase tracking-wide">
                    Purchased Items &amp; Dimension Calculations
                  </span>
                  <button
                    type="button"
                    onClick={addLineItem}
                    className="flex items-center gap-1 px-2.5 py-1 bg-[#420f48] text-white rounded text-[11px] font-semibold hover:bg-[#52135a] cursor-pointer shadow-xs"
                  >
                    <Plus size={11} />
                    <span>Add Item</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-100/80 text-zinc-700 font-semibold border-b border-zinc-200 text-[11px]">
                        <th className="p-2 w-8 text-center">#</th>
                        <th className="p-2 min-w-[200px]">Item Name / Description</th>
                        <th className="p-2 min-w-[170px]">Dimensions (L × W)</th>
                        <th className="p-2 text-right w-20">Quantity</th>
                        <th className="p-2 text-right min-w-[100px]">Secondary quantity</th>
                        <th className="p-2 text-right min-w-[130px] bg-purple-50 text-[#420f48]">
                          Rate / Sec. UOM (₹)
                        </th>
                        <th className="p-2 text-right min-w-[130px] bg-amber-50/70 text-zinc-900">
                          Piece Price (₹)
                        </th>
                        <th className="p-2 text-right w-20">GST %</th>
                        <th className="p-2 text-right min-w-[100px]">Total (₹)</th>
                        <th className="p-2 text-center w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {lineItems.map((item, idx) => {
                        const isDoor =
                          item.dimUnit === 'inch' || (item.itemName || '').toLowerCase().includes('door');
                        return (
                          <tr key={item.id} className="hover:bg-zinc-50/60 align-top">
                            <td className="p-2 text-center text-zinc-400 font-medium">{idx + 1}</td>

                            {/* Item Selector / Custom Item Name */}
                            <td className="p-2 space-y-1">
                              <CatalogItemInput
                                id={`purchase-item-${item.id}`}
                                label={`Item on line ${idx + 1}`}
                                catalog={availableItems}
                                catalogOnly
                                value={availableItems.find(entry => entry.id === item.itemId)?.name || ''}
                                selectedId={item.itemId}
                                nextFocusId={`purchase-quantity-${item.id}`}
                                onCommit={(selected) => {
                                  if (selected && selected.id !== item.itemId) handleItemSelect(idx, selected.id);
                                }}
                                inputClassName="px-2 py-1"
                              />
                              <input
                                type="text"
                                value={item.itemName}
                                onChange={(e) => updateLineField(idx, 'itemName', e.target.value)}
                                placeholder="Item description / details"
                                className="w-full border border-zinc-200 rounded px-2 py-1 text-[11px] bg-zinc-50 focus:bg-white"
                              />
                            </td>

                            {/* Dimensions & Quick Size Buttons */}
                            <td className="p-2 space-y-1">
                              {item.secondaryUom === 'SQF' ? <>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  step="any"
                                  value={item.length || ''}
                                  onChange={(e) =>
                                    updateLineField(idx, 'length', parseFloat(e.target.value) || 0)
                                  }
                                  placeholder="L"
                                  title="Length"
                                  className="w-14 border border-zinc-300 rounded px-1.5 py-1 text-center font-mono text-xs bg-white"
                                />
                                <span className="text-zinc-400">×</span>
                                <input
                                  type="number"
                                  step="any"
                                  value={item.width || ''}
                                  onChange={(e) =>
                                    updateLineField(idx, 'width', parseFloat(e.target.value) || 0)
                                  }
                                  placeholder="W"
                                  title="Width"
                                  className="w-14 border border-zinc-300 rounded px-1.5 py-1 text-center font-mono text-xs bg-white"
                                />
                                <select
                                  value={item.dimUnit}
                                  onChange={(e) =>
                                    updateLineField(idx, 'dimUnit', e.target.value as 'ft' | 'inch')
                                  }
                                  className="border border-zinc-300 rounded px-1 py-1 text-[11px] bg-white font-semibold"
                                >
                                  <option value="ft">ft</option>
                                  <option value="inch">in (÷144)</option>
                                </select>
                              </div>

                              {/* Size Presets */}
                              <div className="flex flex-wrap gap-1">
                                {isDoor ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => applySizePreset(idx, 81, 32, true)}
                                      className="px-1.5 py-0.5 bg-purple-50 hover:bg-purple-100 text-[#420f48] rounded text-[9.5px] font-mono border border-purple-200"
                                    >
                                      81″×32″
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => applySizePreset(idx, 81, 36, true)}
                                      className="px-1.5 py-0.5 bg-purple-50 hover:bg-purple-100 text-[#420f48] rounded text-[9.5px] font-mono border border-purple-200"
                                    >
                                      81″×36″
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => applySizePreset(idx, 78, 30, true)}
                                      className="px-1.5 py-0.5 bg-purple-50 hover:bg-purple-100 text-[#420f48] rounded text-[9.5px] font-mono border border-purple-200"
                                    >
                                      78″×30″
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => applySizePreset(idx, 8, 4, false)}
                                      className="px-1.5 py-0.5 bg-purple-50 hover:bg-purple-100 text-[#420f48] rounded text-[9.5px] font-mono border border-purple-200"
                                    >
                                      8′×4′
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => applySizePreset(idx, 7, 4, false)}
                                      className="px-1.5 py-0.5 bg-purple-50 hover:bg-purple-100 text-[#420f48] rounded text-[9.5px] font-mono border border-purple-200"
                                    >
                                      7′×4′
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => applySizePreset(idx, 7, 3, false)}
                                      className="px-1.5 py-0.5 bg-purple-50 hover:bg-purple-100 text-[#420f48] rounded text-[9.5px] font-mono border border-purple-200"
                                    >
                                      7′×3′
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => applySizePreset(idx, 6, 4, false)}
                                      className="px-1.5 py-0.5 bg-purple-50 hover:bg-purple-100 text-[#420f48] rounded text-[9.5px] font-mono border border-purple-200"
                                    >
                                      6′×4′
                                    </button>
                                  </>
                                )}
                              </div>
                              <span className="text-[10px] text-zinc-500 block">
                                {item.sqftPerUnit.toFixed(2)} Sq.Ft / piece
                              </span>
                              </> : <span className="text-[10px] text-zinc-500">{item.secondaryUom ? getUnitConversionLabel(item.uom, item.secondaryUom, item.sqftPerUnit) : '—'}</span>}
                            </td>

                            {/* Quantity (PCS) */}
                            <td className="p-2 text-right">
                              <input
                                type="number"
                                step="any"
                                min="1"
                                value={item.quantity || ''}
                                id={`purchase-quantity-${item.id}`}
                                aria-label={`Quantity on line ${idx + 1}`}
                                onChange={(e) =>
                                  updateLineField(idx, 'quantity', parseFloat(e.target.value) || 0)
                                }
                                placeholder="Qty"
                                className="w-16 border border-zinc-300 rounded px-1.5 py-1 text-right font-mono font-bold text-xs bg-white"
                              />
                              <span className="text-[10px] text-zinc-400 block mt-0.5">
                                {item.uom || 'PCS'}
                              </span>
                            </td>

                            {/* Total Sq.Ft */}
                            <td className="p-2 text-right font-mono">
                              <div className="font-bold text-zinc-800">
                                {item.totalSqft.toFixed(2)}
                              </div>
                              <span className="text-[10px] text-zinc-400">
                                {item.secondaryUom || '—'}
                              </span>
                            </td>

                            {/* Rate per Sq.Ft (Bidirectional field 1) */}
                            <td className="p-2 text-right bg-purple-50/40">
                              <div className="flex items-center justify-end gap-1">
                                <span className="text-zinc-500 font-semibold">₹</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.ratePerSqft || ''}
                                  onChange={(e) =>
                                    updateLineField(idx, 'ratePerSqft', parseFloat(e.target.value) || 0)
                                  }
                                  placeholder="0.00"
                                  title={`Purchase rate per ${item.secondaryUom || 'secondary unit'}`}
                                  className="w-20 border border-purple-300 rounded px-1.5 py-1 text-right font-mono font-bold text-xs bg-white text-[#420f48] focus:outline-none focus:border-[#420f48]"
                                />
                              </div>
                              <span className="text-[9.5px] text-purple-700 block mt-0.5">
                                / {item.secondaryUom || '—'}
                              </span>
                            </td>

                            {/* Piece / Unit Price (Bidirectional field 2) */}
                            <td className="p-2 text-right bg-amber-50/30">
                              <div className="flex items-center justify-end gap-1">
                                <span className="text-zinc-500 font-semibold">₹</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.unitPrice || ''}
                                  onChange={(e) =>
                                    updateLineField(idx, 'unitPrice', parseFloat(e.target.value) || 0)
                                  }
                                  placeholder="0.00"
                                  title="Purchase Price per Piece"
                                  className="w-20 border border-zinc-300 rounded px-1.5 py-1 text-right font-mono font-bold text-xs bg-white text-zinc-900 focus:outline-none focus:border-[#420f48]"
                                />
                              </div>
                              <span className="text-[9.5px] text-zinc-500 block mt-0.5">
                                / {item.uom || 'PCS'}
                              </span>
                            </td>

                            {/* GST Rate */}
                            <td className="p-2 text-right">
                              <select
                                value={item.gstRate}
                                onChange={(e) =>
                                  updateLineField(idx, 'gstRate', parseFloat(e.target.value) || 0)
                                }
                                className="border border-zinc-300 rounded px-1 py-1 text-xs bg-white"
                              >
                                <option value="0">0%</option>
                                <option value="5">5%</option>
                                <option value="12">12%</option>
                                <option value="18">18%</option>
                                <option value="28">28%</option>
                              </select>
                            </td>

                            {/* Row Total */}
                            <td className="p-2 text-right font-mono font-bold text-zinc-900">
                              ₹{item.total.toFixed(2)}
                            </td>

                            {/* Remove Row */}
                            <td className="p-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeLineItem(idx)}
                                className="p-1 text-zinc-400 hover:text-red-600 rounded"
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Summary Bar */}
              <div className="p-3.5 bg-zinc-50 border border-zinc-200 rounded-md grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <span className="text-zinc-500 font-medium block">Total Amount in Words:</span>
                  <p className="font-bold text-zinc-800 text-xs italic bg-white p-2 rounded border border-zinc-200">
                    {numberToWords(invoiceAmount)}
                  </p>
                </div>

                <div className="space-y-1.5 text-right font-mono text-xs">
                  <div className="flex justify-between">
                    <span className="text-zinc-600 font-sans">Total Taxable Value:</span>
                    <span className="font-semibold text-zinc-800">₹{totalTaxable.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-600 font-sans">CGST ({(totalGst > 0 ? (totalGst / totalTaxable) * 50 : 9).toFixed(1)}%):</span>
                    <span className="font-semibold text-zinc-800">₹{cgst.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-600 font-sans">SGST ({(totalGst > 0 ? (totalGst / totalTaxable) * 50 : 9).toFixed(1)}%):</span>
                    <span className="font-semibold text-zinc-800">₹{sgst.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-zinc-600 font-sans">Round Off:</span>
                    <input
                      type="number"
                      step="0.01"
                      value={roundOff || ''}
                      onChange={(e) => setRoundOff(parseFloat(e.target.value) || 0)}
                      className="w-20 border border-zinc-300 rounded px-1.5 py-0.5 text-right font-mono text-xs bg-white"
                      placeholder="0.00"
                    />
                  </div>
                  <div className="flex justify-between text-sm font-bold text-[#420f48] pt-1 border-t border-zinc-300">
                    <span className="font-sans">Grand Total:</span>
                    <span>₹{invoiceAmount.toFixed(2)}</span>
                  </div>
                  {paymentStatus !== 'Paid' && (
                    <div className="flex justify-between font-bold text-rose-600 pt-0.5">
                      <span className="font-sans">Balance Payable Due:</span>
                      <span>₹{dueAmount.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-1.5 text-zinc-600 hover:bg-zinc-100 rounded border border-zinc-300 cursor-pointer font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold cursor-pointer shadow-xs transition-colors"
                >
                  Save Purchase Bill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Standard Black & White Printable Tax Invoice Modal for Purchases */}
      {billPreviewPurchase && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center p-2 sm:p-4 overflow-y-auto print:p-0 print:m-0 print:static print:bg-white print:overflow-visible print:block print:w-full print:h-auto print:border-none print:shadow-none">
          {/* Print Stylesheet strictly following print rules */}
          <style>{`
            @media print {
              @page {
                size: A4 portrait;
                margin: 5mm;
              }
              html, body {
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                color: #000000 !important;
                height: auto !important;
                overflow: visible !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              .print-no-display,
              .no-print,
              header,
              aside,
              nav {
                display: none !important;
              }
              .print-invoice-wrapper {
                margin: 0 !important;
                padding: 0 !important;
                width: 100% !important;
                max-width: 100% !important;
                box-shadow: none !important;
                border: none !important;
                display: block !important;
              }
              .print-invoice-container {
                border: 1.5px solid #000000 !important;
                width: 100% !important;
                margin: 0 !important;
              }
            }
          `}</style>

          <div className="bg-white rounded-[4px] shadow-2xl border border-zinc-400 w-full max-w-4xl overflow-hidden my-4 print:my-0 print:border-none print:shadow-none print-invoice-wrapper">
            {/* Modal Control Header (Hidden when printing) */}
            <div className="flex items-center justify-between px-5 py-2.5 bg-[#181c32] text-white print-no-display print:hidden">
              <div className="flex items-center gap-2">
                <FileText size={15} />
                <span className="font-bold text-xs uppercase tracking-wide">
                  Purchase Inward Bill #{billPreviewPurchase.invoiceNumber} — Bill Preview
                </span>
                <span className="text-[10px] bg-zinc-700 px-2 py-0.5 rounded font-mono">
                  IST: {getIstTimestamp(billPreviewPurchase.createdAt)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-1 bg-white hover:bg-zinc-100 text-black rounded text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Printer size={13} />
                  <span>Print Bill</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBillPreviewPurchase(null)}
                  className="p-1 text-white/80 hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Standard Black & White Printable Tax Invoice Container */}
            <div className="p-4 sm:p-6 print:p-0 bg-white">
              {(() => {
                let parsedItems: any[] = [];
                let parsedPaymentMode = 'Cash';
                let parsedUpi = '';
                let parsedTxn = '';
                let parsedPaid = billPreviewPurchase.paymentStatus === 'Paid' ? billPreviewPurchase.invoiceAmount : 0;

                try {
                  if (billPreviewPurchase.itemsJson) {
                    const parsed = JSON.parse(billPreviewPurchase.itemsJson);
                    if (parsed) {
                      if (Array.isArray(parsed.items)) parsedItems = parsed.items;
                      if (parsed.paymentMode) parsedPaymentMode = parsed.paymentMode;
                      if (parsed.upiId) parsedUpi = parsed.upiId;
                      if (parsed.transactionId) parsedTxn = parsed.transactionId;
                      if (parsed.paidAmount !== undefined) parsedPaid = parsed.paidAmount;
                    }
                  }
                } catch (e) {
                  console.error(e);
                }

                return (
                  <div className="border-[1.5px] border-black bg-white text-black font-sans text-[11px] leading-tight print-invoice-container">
                    {/* 1. Header */}
                    <div className="text-center py-1.5 border-b-[1.5px] border-black font-extrabold text-[13px] tracking-widest uppercase bg-zinc-50/80">
                      PURCHASE INWARD INVOICE
                    </div>

                    {/* 2. Fixed Header Section (Company Info & Invoice Meta) */}
                    <div className="grid grid-cols-12 border-b border-black">
                      {/* Left: Company / Purchaser Details */}
                      <div className="col-span-7 border-r border-black p-2.5 space-y-1">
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
                      <div className="col-span-5 p-2.5 space-y-1 bg-zinc-50/40 font-mono text-[10.5px]">
                        <div className="flex justify-between">
                          <span className="font-bold font-sans">Bill No:</span>
                          <span className="font-bold text-xs">{billPreviewPurchase.invoiceNumber}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-bold font-sans">Bill Date:</span>
                          <span>{billPreviewPurchase.invoiceDate}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-bold font-sans">Timestamp (IST):</span>
                          <span>{getIstTimestamp(billPreviewPurchase.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    {/* 3. Supplier Details */}
                    <div className="p-2.5 border-b border-black space-y-0.5">
                      <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-600 block">
                        Supplier / Vendor Details:
                      </span>
                      <p className="font-bold text-[12px] uppercase">
                        {billPreviewPurchase.supplierName}
                      </p>
                      <p className="text-[10px] text-zinc-800">
                        Authorized Mill / Factory Dispatcher
                      </p>
                    </div>

                    {/* 4. Rectangular Items Table (Strictly NO UOM and NO Secondary UOM columns per Rule #9) */}
                    <div className="w-full overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[10.5px]">
                        <thead>
                          <tr className="bg-zinc-100 font-bold border-b border-black">
                            <th className="py-1.5 px-1.5 border-r border-black w-8 text-center">Sr.</th>
                            <th className="py-1.5 px-2 border-r border-black">Item Description</th>
                            <th className="py-1.5 px-2 border-r border-black text-right w-16">Quantity</th>
                            <th className="py-1.5 px-2 border-r border-black text-right w-24">
                              Rate / Sec. UOM (₹)
                            </th>
                            <th className="py-1.5 px-2 border-r border-black text-right w-20">
                              Unit Rate (₹)
                            </th>
                            <th className="py-1.5 px-2 border-r border-black text-right w-24">
                              Price of Qty (₹)
                            </th>
                            <th className="py-1.5 px-2 text-right w-24">Total (₹)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {parsedItems.length > 0 ? (
                            parsedItems.map((line: any, idx: number) => {
                              const hasSec = Boolean(line.secondaryUom);
                              const dimStr =
                                line.length && line.width
                                  ? ` (${line.length} × ${line.width} ${line.dimUnit || 'ft'})`
                                  : '';
                              return (
                                <tr key={idx} className="border-b border-black">
                                  <td className="py-1.5 px-1.5 text-center border-r border-black font-medium">
                                    {idx + 1}
                                  </td>
                                  <td className="py-1.5 px-2 border-r border-black">
                                    <span className="font-bold uppercase text-[11px] block">
                                      {getPrintedItemName(line)}
                                    </span>
                                    {line.secondaryUom === 'SQF' && line.sqftPerUnit > 0 && (
                                      <span className="text-[9px] text-zinc-600 block">
                                        Total Area: {Number(line.totalSqft || 0).toFixed(2)} Sq.Ft ({line.sqftPerUnit} Sq.Ft/piece)
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 px-2 text-right border-r border-black font-mono font-bold">
                                    {line.quantity}
                                  </td>
                                  <td className="py-1.5 px-2 text-right border-r border-black font-mono">
                                    {hasSec && Number(line.ratePerSqft) > 0 ? (
                                      <span>₹{Number(line.ratePerSqft).toFixed(2)}</span>
                                    ) : (
                                      '-'
                                    )}
                                  </td>
                                  <td className="py-1.5 px-2 text-right border-r border-black font-mono font-semibold">
                                    ₹{Number(line.unitPrice || 0).toFixed(2)}
                                  </td>
                                  <td className="py-1.5 px-2 text-right border-r border-black font-mono font-bold">
                                    ₹{Number(line.priceOfQuantity || 0).toLocaleString('en-IN', {
                                      minimumFractionDigits: 2,
                                    })}
                                  </td>
                                  <td className="py-1.5 px-2 text-right font-mono font-bold">
                                    ₹{Number(line.total || 0).toLocaleString('en-IN', {
                                      minimumFractionDigits: 2,
                                    })}
                                  </td>
                                </tr>
                              );
                            })
                          ) : (
                            <tr className="border-b border-black">
                              <td className="py-1.5 px-1.5 text-center border-r border-black font-medium">
                                1
                              </td>
                              <td className="py-1.5 px-2 border-r border-black font-bold uppercase">
                                General Inward Material
                              </td>
                              <td className="py-1.5 px-2 text-right border-r border-black font-mono font-bold">
                                1
                              </td>
                              <td className="py-1.5 px-2 text-right border-r border-black font-mono">
                                -
                              </td>
                              <td className="py-1.5 px-2 text-right border-r border-black font-mono font-semibold">
                                ₹{billPreviewPurchase.taxableValue.toFixed(2)}
                              </td>
                              <td className="py-1.5 px-2 text-right border-r border-black font-mono font-bold">
                                ₹{billPreviewPurchase.taxableValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono font-bold">
                                ₹{billPreviewPurchase.invoiceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                          )}

                          {/* Padding Empty Rows if items list is small */}
                          {(parsedItems.length > 0 ? parsedItems.length : 1) < 4 &&
                            Array.from({ length: 4 - (parsedItems.length > 0 ? parsedItems.length : 1) }).map((_, pIdx) => (
                              <tr key={`pad-${pIdx}`} className="border-b border-black h-7">
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td></td>
                              </tr>
                            ))}
                        </tbody>

                        {/* Table Totals Footers */}
                        <tfoot>
                          <tr className="bg-zinc-50 border-t border-black font-bold">
                            <td colSpan={5} className="py-1.5 px-3 text-right border-r border-black">
                              Taxable Value / Subtotal:
                            </td>
                            <td colSpan={2} className="py-1.5 px-3 text-right font-mono font-bold">
                              ₹{billPreviewPurchase.taxableValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                          <tr className="bg-white border-t border-black">
                            <td colSpan={5} className="py-1 px-3 text-right border-r border-black text-zinc-700">
                              CGST:
                            </td>
                            <td colSpan={2} className="py-1 px-3 text-right font-mono font-semibold">
                              ₹{billPreviewPurchase.cgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                          <tr className="bg-white border-t border-black">
                            <td colSpan={5} className="py-1 px-3 text-right border-r border-black text-zinc-700">
                              SGST:
                            </td>
                            <td colSpan={2} className="py-1 px-3 text-right font-mono font-semibold">
                              ₹{billPreviewPurchase.sgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                          {Number(billPreviewPurchase.roundOff) !== 0 && (
                            <tr className="bg-white border-t border-black">
                              <td colSpan={5} className="py-1 px-3 text-right border-r border-black text-zinc-700">
                                Round Off:
                              </td>
                              <td colSpan={2} className="py-1 px-3 text-right font-mono font-semibold">
                                {billPreviewPurchase.roundOff >= 0 ? '+' : ''}{billPreviewPurchase.roundOff.toFixed(2)}
                              </td>
                            </tr>
                          )}
                          <tr className="bg-zinc-100 border-t-[1.5px] border-black font-black text-[12px]">
                            <td colSpan={5} className="py-2 px-3 text-right border-r border-black uppercase tracking-wider">
                              Invoice Total:
                            </td>
                            <td colSpan={2} className="py-2 px-3 text-right font-mono font-black text-[13px]">
                              ₹{billPreviewPurchase.invoiceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {/* 5. Amount in Words */}
                    <div className="p-2 border-b border-black bg-zinc-50/50">
                      <span className="font-bold text-[10px] uppercase text-zinc-600 block">
                        Invoice Total (in words):
                      </span>
                      <p className="font-extrabold text-[11px] italic tracking-wide">
                        {numberToWords(billPreviewPurchase.invoiceAmount)}
                      </p>
                    </div>

                    {/* 6. Payment Status & Terms */}
                    <div className="grid grid-cols-12 border-b border-black">
                      <div className="col-span-8 p-2.5 border-r border-black space-y-1">
                        <span className="font-bold text-[10px] uppercase text-zinc-600 block">
                          Payment Settlement Details:
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-bold">Status:</span>
                          <span className="font-black px-1.5 py-0.5 border border-black uppercase text-[10px]">
                            {billPreviewPurchase.paymentStatus}
                          </span>
                          <span className="text-zinc-700 ml-2">
                            Mode: <strong>{parsedPaymentMode || 'Cash'}</strong>
                          </span>
                        </div>
                        {parsedUpi && (
                          <div className="text-[10px]">
                            <span>UPI ID: </span>
                            <span className="font-mono font-bold">{parsedUpi}</span>
                          </div>
                        )}
                        {parsedTxn && (
                          <div className="text-[10px]">
                            <span>Ref / Txn ID: </span>
                            <span className="font-mono font-bold">{parsedTxn}</span>
                          </div>
                        )}
                        {billPreviewPurchase.dueAmount > 0 && (
                          <div className="text-[10.5px] font-bold text-black mt-1">
                            Payable Balance Due: ₹{billPreviewPurchase.dueAmount.toFixed(2)}
                          </div>
                        )}
                      </div>

                      <div className="col-span-4 p-2.5 flex flex-col justify-between items-center text-center">
                        <span className="text-[9.5px] text-zinc-600 font-semibold uppercase">
                          For Shri Sharda Traders
                        </span>
                        <div className="h-10"></div>
                        <span className="text-[10px] font-bold border-t border-black pt-0.5 w-full">
                          Authorized Signatory
                        </span>
                      </div>
                    </div>

                    {/* 7. Footer Note */}
                    <div className="p-1.5 text-center text-[9px] text-zinc-600 bg-zinc-50">
                      * This is a computer-generated inward tax invoice recorded in system. Timestamp (IST):{' '}
                      {getIstTimestamp(billPreviewPurchase.createdAt)}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
