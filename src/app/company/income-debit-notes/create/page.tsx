'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Settings,
  ChevronLeft,
  ChevronRight,
  Edit,
} from 'lucide-react';
import CatalogItemInput from '@/components/CatalogItemInput';

interface LedgerOption {
  id: string;
  name: string;
  gstin?: string | null;
}

interface ItemOption {
  id: string;
  name: string;
  primaryUom?: { name: string; uqc: string };
  mrp: number;
  gstRate: number;
  isGstApplicable: boolean;
  customLengthDefault?: string | null;
  customWidthDefault?: string | null;
  customPcsDefault?: string | null;
}

interface LineItem {
  itemId: string;
  itemName: string;
  ledgerId: string;
  uom: string;
  quantity: number;
  length: string;
  width: string;
  pcs: string;
  dozen: string;
  unitPrice: number;
  discount: number;
  gstRate: number;
  total: number;
}

export default function CreateDebitNotePage() {
  const router = useRouter();

  // Reference data
  const [parties, setParties] = useState<LedgerOption[]>([]);
  const [items, setItems] = useState<ItemOption[]>([]);
  const [invoices, setInvoices] = useState<{ invoiceNumber: string; invoiceDate: string }[]>([]);
  const [loading, setLoading] = useState(true);

  // Form Fields
  const [debitNoteNumber, setDebitNoteNumber] = useState('DN- 1');
  const [debitNoteDate, setDebitNoteDate] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [gstin, setGstin] = useState('');
  const [originalInvoiceNo, setOriginalInvoiceNo] = useState('');
  const [originalInvoiceDate, setOriginalInvoiceDate] = useState('');
  const [billingAddress, setBillingAddress] = useState('');

  // Mode
  const [invoiceMode, setInvoiceMode] = useState<'item' | 'accounting'>('item');

  // Dynamic Line Items
  const [lineItems, setLineItems] = useState<LineItem[]>([
    {
      itemId: '',
      itemName: '',
      ledgerId: '',
      uom: '',
      quantity: 1,
      length: '8 ft',
      width: '4 ft',
      pcs: '1',
      dozen: '',
      unitPrice: 0,
      discount: 0,
      gstRate: 0,
      total: 0,
    },
  ]);

  const [roundOff, setRoundOff] = useState(0);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    async function loadData() {
      try {
        const [ledgersRes, itemsRes, salesRes, debitNotesRes] = await Promise.all([
          fetch('/api/ledgers'),
          fetch('/api/items'),
          fetch('/api/sales'),
          fetch('/api/debit-notes'),
        ]);

        const ledgersData = await ledgersRes.json();
        const itemsData = await itemsRes.json();
        const salesData = await salesRes.json();
        const notesData = await debitNotesRes.json();

        if (Array.isArray(ledgersData)) setParties(ledgersData);
        if (Array.isArray(itemsData)) setItems(itemsData);
        if (Array.isArray(salesData)) setInvoices(salesData);

        const count = Array.isArray(notesData) ? notesData.length + 1 : 1;
        setDebitNoteNumber(`DN- ${count}`);
        setDebitNoteDate(new Date().toISOString().slice(0, 10).split('-').reverse().join('-'));
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const handleSelectParty = (partyId: string) => {
    setSelectedPartyId(partyId);
    const found = parties.find((p) => p.id === partyId);
    if (found) setGstin(found.gstin || '');
    else setGstin('');
  };

  const handleSelectInvoice = (invNo: string) => {
    setOriginalInvoiceNo(invNo);
    const found = invoices.find((i) => i.invoiceNumber === invNo);
    if (found) setOriginalInvoiceDate(found.invoiceDate);
  };

  const handleItemSelect = (index: number, itemId: string) => {
    const item = items.find((i) => i.id === itemId);
    const updated = [...lineItems];
    if (item) {
      const price = item.mrp || 0;
      const gst = item.isGstApplicable ? item.gstRate : 0;
      const qty = updated[index].quantity || 1;
      const total = qty * price + (qty * price * gst) / 100;

      updated[index] = {
        ...updated[index],
        itemId: item.id,
        itemName: item.name,
        uom: item.primaryUom?.uqc || 'PCS',
        unitPrice: price,
        length: item.customLengthDefault || '8 ft',
        width: item.customWidthDefault || '4 ft',
        pcs: item.customPcsDefault || '1',
        gstRate: gst,
        total,
      };
    } else {
      updated[index] = {
        ...updated[index],
        itemId: '',
        itemName: '',
        unitPrice: 0,
        total: 0,
      };
    }
    setLineItems(updated);
  };

  const updateLineItem = (index: number, field: keyof LineItem, value: any) => {
    const updated = [...lineItems];
    const item = { ...updated[index], [field]: value };

    const qty = Number(item.quantity) || 0;
    const price = Number(item.unitPrice) || 0;
    const disc = Number(item.discount) || 0;
    const gstRate = Number(item.gstRate) || 0;

    const baseAmount = Math.max(0, qty * price - disc);
    const gstAmount = (baseAmount * gstRate) / 100;
    item.total = baseAmount + gstAmount;

    updated[index] = item;
    setLineItems(updated);
  };

  const addLineItem = () => {
    setLineItems([
      ...lineItems,
      {
        itemId: '',
        itemName: '',
        ledgerId: '',
        uom: '',
        quantity: 1,
        length: '8 ft',
        width: '4 ft',
        pcs: '1',
        dozen: '',
        unitPrice: 0,
        discount: 0,
        gstRate: 0,
        total: 0,
      },
    ]);
  };

  const removeLineItem = (index: number) => {
    if (lineItems.length === 1) return;
    setLineItems(lineItems.filter((_, i) => i !== index));
  };

  // Dynamic Summaries
  const taxableValue = lineItems.reduce((acc, curr) => {
    const qty = Number(curr.quantity) || 0;
    const price = Number(curr.unitPrice) || 0;
    const disc = Number(curr.discount) || 0;
    return acc + Math.max(0, qty * price - disc);
  }, 0);

  const gstValue = lineItems.reduce((acc, curr) => {
    const qty = Number(curr.quantity) || 0;
    const price = Number(curr.unitPrice) || 0;
    const disc = Number(curr.discount) || 0;
    const gstRate = Number(curr.gstRate) || 0;
    const base = Math.max(0, qty * price - disc);
    return acc + (base * gstRate) / 100;
  }, 0);

  const cgst = gstValue / 2;
  const sgst = gstValue / 2;
  const grandTotal = Math.round((taxableValue + gstValue + Number(roundOff)) * 100) / 100;

  const handleSave = async (andNew = false) => {
    if (!debitNoteNumber.trim()) {
      setErrorMsg('Debit Note Number is required');
      return;
    }
    const selectedParty = parties.find((p) => p.id === selectedPartyId);
    const partyName = selectedParty ? selectedParty.name : 'Counter Sales';

    try {
      setSaving(true);
      setErrorMsg('');

      const res = await fetch('/api/debit-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          debitNoteNumber,
          debitNoteDate,
          partyName,
          taxableValue,
          cgst,
          sgst,
          igst: 0,
          roundOff,
          invoiceAmount: grandTotal,
          dueAmount: grandTotal,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to save debit note');
      }

      if (andNew) {
        setDebitNoteNumber(`DN- ${Date.now().toString().slice(-4)}`);
      } else {
        router.push('/company/income-debit-notes');
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 max-w-7xl mx-auto space-y-4">
      {/* Top Header & Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-5 py-3 rounded-md shadow-xs border border-zinc-200">
        <div className="flex items-center gap-3">
          <Link href="/company/income-debit-notes" className="p-1 hover:bg-zinc-100 rounded text-zinc-600">
            <ArrowLeft size={16} />
          </Link>
          <h2 className="text-base font-bold text-[#420f48]">Add Debit Notes</h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 border border-zinc-200 rounded p-0.5">
            <button className="p-1 hover:bg-zinc-100 rounded text-zinc-600">
              <ChevronLeft size={14} />
            </button>
            <button className="p-1 hover:bg-zinc-100 rounded text-zinc-600">
              <ChevronRight size={14} />
            </button>
          </div>
          <button className="p-1.5 border border-zinc-200 rounded hover:bg-zinc-100 text-zinc-600">
            <Settings size={15} />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 text-xs text-red-600 bg-red-50 rounded border border-red-200">
          {errorMsg}
        </div>
      )}

      {/* Invoice Details Card */}
      <div className="bg-white p-5 rounded-md border border-zinc-200 shadow-xs space-y-4 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
              Debit Note Number <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={debitNoteNumber}
              onChange={(e) => setDebitNoteNumber(e.target.value)}
              className="w-full px-3 py-1.5 border border-zinc-300 rounded font-semibold text-zinc-800 focus:outline-none focus:border-[#420f48]"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
              Debit Note Date <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={debitNoteDate}
              onChange={(e) => setDebitNoteDate(e.target.value)}
              className="w-full px-3 py-1.5 border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
            />
          </div>
        </div>

        {/* Party Details Row */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-1">
          <div>
            <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
              Select Party <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-1">
              <select
                value={selectedPartyId}
                onChange={(e) => handleSelectParty(e.target.value)}
                className="w-full px-3 py-1.5 border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
              >
                <option value="">Select Party *</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <Link
                href="/company/ledgers"
                className="p-1.5 border border-zinc-300 rounded hover:bg-zinc-100 text-[#420f48]"
              >
                <Plus size={13} />
              </Link>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
              GSTIN
            </label>
            <input
              type="text"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              placeholder="e.g. 24AAAAA0000A1Z5"
              className="w-full px-3 py-1.5 border border-zinc-300 rounded font-mono text-[11px]"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
              Original Invoice No
            </label>
            <select
              value={originalInvoiceNo}
              onChange={(e) => handleSelectInvoice(e.target.value)}
              className="w-full px-3 py-1.5 border border-zinc-300 rounded bg-white"
            >
              <option value="">Select Invoice</option>
              {invoices.map((inv) => (
                <option key={inv.invoiceNumber} value={inv.invoiceNumber}>
                  #{inv.invoiceNumber} ({inv.invoiceDate})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
              Original Invoice Date
            </label>
            <input
              type="text"
              value={originalInvoiceDate}
              onChange={(e) => setOriginalInvoiceDate(e.target.value)}
              placeholder="DD-MM-YYYY"
              className="w-full px-3 py-1.5 border border-zinc-300 rounded"
            />
          </div>
        </div>

        <div>
          <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
            Billing Address
          </label>
          <div className="relative">
            <input
              type="text"
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              placeholder="Billing Address"
              className="w-full pl-3 pr-8 py-1.5 border border-zinc-300 rounded"
            />
            <Edit size={13} className="absolute right-2.5 top-2 text-zinc-400 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Item Details Table (Matching Screenshot 2) */}
      <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
        <div className="p-3 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between">
          <span className="font-bold text-xs text-[#420f48]">Item Details</span>
          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="invoiceMode"
                checked={invoiceMode === 'item'}
                onChange={() => setInvoiceMode('item')}
                className="text-[#420f48] focus:ring-0"
              />
              <span className="font-medium text-zinc-800">Item Invoice</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="invoiceMode"
                checked={invoiceMode === 'accounting'}
                onChange={() => setInvoiceMode('accounting')}
                className="text-[#420f48] focus:ring-0"
              />
              <span className="text-zinc-600">Accounting Invoice</span>
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[1200px]">
            <thead>
              <tr className="bg-[#420f48] text-white font-semibold">
                <th className="py-2 px-2 text-center w-10 border-r border-[#521559]">Sr No.</th>
                <th className="py-2 px-3 border-r border-[#521559] min-w-[180px]">Item</th>
                <th className="py-2 px-3 border-r border-[#521559] min-w-[140px]">Ledger</th>
                <th className="py-2 px-2 border-r border-[#521559] w-20">UOM</th>
                <th className="py-2 px-2 text-right border-r border-[#521559] w-20">Quantity</th>
                <th className="py-2 px-2 border-r border-[#521559] w-20 bg-[#340b3a]">Length</th>
                <th className="py-2 px-2 border-r border-[#521559] w-20 bg-[#340b3a]">Width</th>
                <th className="py-2 px-2 border-r border-[#521559] w-16 bg-[#340b3a]">Pcs</th>
                <th className="py-2 px-2 border-r border-[#521559] w-16 bg-[#340b3a]">Dozen</th>
                <th className="py-2 px-2 text-right border-r border-[#521559] w-28">Unit Price</th>
                <th className="py-2 px-2 text-right border-r border-[#521559] w-20">Discount</th>
                <th className="py-2 px-2 border-r border-[#521559] w-24">GST Rate</th>
                <th className="py-2 px-3 text-right border-r border-[#521559] w-28">Total</th>
                <th className="py-2 px-2 text-center w-10"></th>
              </tr>
            </thead>

            <tbody>
              {lineItems.map((line, idx) => (
                <tr key={idx} className="border-b border-zinc-200 hover:bg-zinc-50">
                  <td className="py-2 px-2 text-center text-zinc-500 border-r border-zinc-100">{idx + 1}</td>
                  <td className="py-2 px-2 border-r border-zinc-100">
                    <div className="flex items-center gap-1">
                      <div className="min-w-0 flex-1">
                        <CatalogItemInput
                          id={`debit-item-${idx}`}
                          label={`Item on line ${idx + 1}`}
                          catalog={items}
                          catalogOnly
                          value={line.itemName}
                          selectedId={line.itemId}
                          nextFocusId={`debit-quantity-${idx}`}
                          onCommit={(item) => {
                            if (item && item.id !== line.itemId) handleItemSelect(idx, item.id);
                          }}
                          inputClassName="px-2 py-1"
                        />
                      </div>
                      <Link
                        href="/company/item-master/create"
                        className="p-1 border border-zinc-300 rounded hover:bg-zinc-100 text-[#420f48]"
                      >
                        <Plus size={12} />
                      </Link>
                    </div>
                  </td>

                  <td className="py-2 px-2 border-r border-zinc-100">
                    <input
                      type="text"
                      value={line.ledgerId || 'Sales Return'}
                      onChange={(e) => updateLineItem(idx, 'ledgerId', e.target.value)}
                      className="w-full px-2 py-1 text-xs border border-zinc-300 rounded"
                    />
                  </td>

                  <td className="py-2 px-2 border-r border-zinc-100">
                    <input
                      type="text"
                      value={line.uom}
                      onChange={(e) => updateLineItem(idx, 'uom', e.target.value)}
                      className="w-full px-1.5 py-1 text-xs border border-zinc-300 rounded text-center"
                    />
                  </td>

                  <td className="py-2 px-2 border-r border-zinc-100">
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={line.quantity}
                      id={`debit-quantity-${idx}`}
                      aria-label={`Quantity on line ${idx + 1}`}
                      onChange={(e) => updateLineItem(idx, 'quantity', e.target.value)}
                      className="w-full px-1.5 py-1 text-xs border border-zinc-300 rounded text-right font-semibold"
                    />
                  </td>

                  <td className="py-2 px-2 border-r border-zinc-100">
                    <input
                      type="text"
                      value={line.length}
                      onChange={(e) => updateLineItem(idx, 'length', e.target.value)}
                      className="w-full px-1.5 py-1 text-xs border border-zinc-300 rounded text-center"
                    />
                  </td>
                  <td className="py-2 px-2 border-r border-zinc-100">
                    <input
                      type="text"
                      value={line.width}
                      onChange={(e) => updateLineItem(idx, 'width', e.target.value)}
                      className="w-full px-1.5 py-1 text-xs border border-zinc-300 rounded text-center"
                    />
                  </td>
                  <td className="py-2 px-2 border-r border-zinc-100">
                    <input
                      type="text"
                      value={line.pcs}
                      onChange={(e) => updateLineItem(idx, 'pcs', e.target.value)}
                      className="w-full px-1.5 py-1 text-xs border border-zinc-300 rounded text-center"
                    />
                  </td>
                  <td className="py-2 px-2 border-r border-zinc-100">
                    <input
                      type="text"
                      value={line.dozen}
                      onChange={(e) => updateLineItem(idx, 'dozen', e.target.value)}
                      className="w-full px-1.5 py-1 text-xs border border-zinc-300 rounded text-center"
                    />
                  </td>

                  <td className="py-2 px-2 border-r border-zinc-100">
                    <input
                      type="number"
                      step="0.01"
                      value={line.unitPrice}
                      onChange={(e) => updateLineItem(idx, 'unitPrice', e.target.value)}
                      className="w-full px-1.5 py-1 text-xs border border-zinc-300 rounded text-right font-semibold"
                    />
                  </td>

                  <td className="py-2 px-2 border-r border-zinc-100">
                    <input
                      type="number"
                      step="0.01"
                      value={line.discount}
                      onChange={(e) => updateLineItem(idx, 'discount', e.target.value)}
                      className="w-full px-1.5 py-1 text-xs border border-zinc-300 rounded text-right"
                    />
                  </td>

                  <td className="py-2 px-2 border-r border-zinc-100">
                    <select
                      value={line.gstRate}
                      onChange={(e) => updateLineItem(idx, 'gstRate', e.target.value)}
                      className="w-full px-1.5 py-1 text-xs border border-zinc-300 rounded bg-white text-center"
                    >
                      <option value="0">0%</option>
                      <option value="5">5%</option>
                      <option value="12">12%</option>
                      <option value="18">18%</option>
                      <option value="28">28%</option>
                    </select>
                  </td>

                  <td className="py-2 px-3 text-right font-bold text-zinc-800 border-r border-zinc-100 font-mono">
                    ₹{line.total.toFixed(2)}
                  </td>

                  <td className="py-2 px-2 text-center">
                    <button
                      type="button"
                      onClick={() => removeLineItem(idx)}
                      disabled={lineItems.length === 1}
                      className="text-zinc-400 hover:text-rose-600 disabled:opacity-20"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-3 border-t border-zinc-200 bg-zinc-50 flex items-center justify-between">
          <button
            type="button"
            onClick={addLineItem}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold text-xs shadow-xs"
          >
            <span>Line Item</span> <Plus size={13} />
          </button>
          <span className="text-xs text-zinc-500">
            Total {lineItems.length} line item(s)
          </span>
        </div>
      </div>

      {/* Summary Box */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-md border border-zinc-200 shadow-xs space-y-4 text-xs">
          <div>
            <label className="text-[11px] font-semibold text-zinc-700 block mb-1">Upload Document</label>
            <input type="file" className="w-full p-2 border border-zinc-300 rounded bg-zinc-50" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-md border border-zinc-200 shadow-xs space-y-2 text-xs">
          <div className="flex justify-between py-1 border-b border-zinc-100">
            <span className="text-zinc-600">Taxable Value</span>
            <span className="font-mono font-semibold text-zinc-800">₹{taxableValue.toFixed(2)}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-zinc-100">
            <span className="text-zinc-600">CGST</span>
            <span className="font-mono text-zinc-600">₹{cgst.toFixed(2)}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-zinc-100">
            <span className="text-zinc-600">SGST</span>
            <span className="font-mono text-zinc-600">₹{sgst.toFixed(2)}</span>
          </div>
          <div className="flex items-center justify-between py-1 border-b border-zinc-100">
            <span className="text-zinc-600">Round off Amount</span>
            <input
              type="number"
              step="0.01"
              value={roundOff}
              onChange={(e) => setRoundOff(parseFloat(e.target.value) || 0)}
              className="w-24 px-2 py-0.5 border border-zinc-300 rounded text-right font-mono text-xs"
            />
          </div>
          <div className="flex justify-between py-2 border-t-2 border-zinc-300 text-sm font-bold text-[#420f48]">
            <span>Grand Total (₹)</span>
            <span className="font-mono">₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-3 pt-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSave(false)}
          className="px-6 py-2 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold text-xs shadow-xs disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSave(true)}
          className="px-6 py-2 bg-[#55165c] hover:bg-[#420f48] text-white rounded font-semibold text-xs shadow-xs disabled:opacity-50"
        >
          Save & New
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            handleSave(false);
            window.print();
          }}
          className="px-6 py-2 bg-[#2d0532] hover:bg-[#420f48] text-white rounded font-semibold text-xs shadow-xs disabled:opacity-50"
        >
          Save & Print
        </button>
        <Link
          href="/company/income-debit-notes"
          className="px-5 py-2 text-xs border border-zinc-300 hover:bg-zinc-100 rounded text-zinc-700 font-medium"
        >
          Back
        </Link>
      </div>
    </div>
  );
}
