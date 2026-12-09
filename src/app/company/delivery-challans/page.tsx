'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Search,
  Plus,
  FileSpreadsheet,
  Truck,
  Edit3,
  FileText,
  Printer,
  CheckCircle2,
  Clock,
  ArrowRight,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import DeliveryChallanPreview from '@/components/DeliveryChallanPreview';
import { toChallanPrintItem, type DeliveryChallan } from '@/lib/deliveryChallan';
import { useSyncRefresh } from '@/lib/useSyncRefresh';

export default function DeliveryChallansPage() {
  const syncVersion = useSyncRefresh();
  const [challans, setChallans] = useState<DeliveryChallan[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'unbilled' | 'billed'>('all');
  const [previewChallan, setPreviewChallan] = useState<DeliveryChallan | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/delivery-challans', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Failed to load delivery challans');
        const records: DeliveryChallan[] = await response.json();
        if (!controller.signal.aborted) { setChallans(records); setLoadError(''); }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('Could not load delivery challans. Refresh to try again.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [syncVersion]);

  const handleExportExcel = () => {
    if (challans.length === 0) {
      alert('No delivery challans to export');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(challans);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'DeliveryChallans');
    XLSX.writeFile(wb, `DeliveryChallans_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const unbilledCount = challans.filter((c) => (c.billingStatus || 'Unbilled') !== 'Billed').length;
  const billedCount = challans.filter((c) => c.billingStatus === 'Billed').length;

  const filteredChallans = challans.filter((c) => {
    const q = search.toLowerCase();
    const matchesSearch =
      c.challanNumber.toLowerCase().includes(q) ||
      c.partyName.toLowerCase().includes(q) ||
      (c.invoiceNumber && c.invoiceNumber.toLowerCase().includes(q));
    if (!matchesSearch) return false;
    if (activeTab === 'unbilled') return (c.billingStatus || 'Unbilled') !== 'Billed';
    if (activeTab === 'billed') return c.billingStatus === 'Billed';
    return true;
  });

  const totalSum = filteredChallans.reduce((acc, c) => acc + (c.totalAmount || 0), 0);

  return (
    <div className="delivery-challan-print-scope p-4 space-y-3">
      {/* Top Header */}
      <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Truck className="text-[#420f48]" size={18} />
            <h2 className="text-sm font-bold text-zinc-800">Delivery Challans (Goods Dispatch)</h2>
          </div>
          <span className="px-2 py-0.5 bg-purple-50 text-[#420f48] rounded text-[11px] font-semibold border border-purple-200">
            {filteredChallans.length} Challans
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/company/delivery-challans/create"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded text-xs font-semibold shadow-xs cursor-pointer transition-colors"
          >
            <Plus size={13} />
            <span>Create Delivery Challan</span>
          </Link>
          <button
            type="button"
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold shadow-xs cursor-pointer transition-colors"
          >
            <FileSpreadsheet size={13} />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Status Tabs */}
        <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-md border border-zinc-200">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`px-3 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
              activeTab === 'all'
                ? 'bg-white text-zinc-900 shadow-xs font-bold'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            All ({challans.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('unbilled')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
              activeTab === 'unbilled'
                ? 'bg-amber-500 text-white shadow-xs font-bold'
                : 'text-amber-800 hover:bg-amber-100/50'
            }`}
          >
            <Clock size={12} />
            <span>Unbilled / Pending Bill</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
              activeTab === 'unbilled' ? 'bg-amber-700 text-white' : 'bg-amber-100 text-amber-900 font-bold'
            }`}>
              {unbilledCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('billed')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
              activeTab === 'billed'
                ? 'bg-emerald-600 text-white shadow-xs font-bold'
                : 'text-emerald-800 hover:bg-emerald-100/50'
            }`}
          >
            <CheckCircle2 size={12} />
            <span>Billed</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
              activeTab === 'billed' ? 'bg-emerald-800 text-white' : 'bg-emerald-100 text-emerald-900 font-bold'
            }`}>
              {billedCount}
            </span>
          </button>
        </div>

        {/* Search */}
        <div className="relative flex-1 max-w-sm">
          <Search size={13} className="absolute left-2.5 top-2.5 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search challan #, party, invoice #..."
            className="w-full pl-8 pr-3 py-1.5 border border-zinc-200 rounded text-xs focus:outline-none focus:border-[#420f48]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-purple-50/60 border-b border-purple-100 text-zinc-700 font-semibold">
                <th className="p-2.5 w-12 text-center">Sr.</th>
                <th className="p-2.5">Challan No</th>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Party Name</th>
                <th className="p-2.5">Items</th>
                <th className="p-2.5 text-center">Dispatch Status</th>
                <th className="p-2.5 text-center">Billing Status</th>
                <th className="p-2.5 text-center w-52">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-600">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-zinc-400">
                    Loading delivery challans...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-red-700" role="alert">{loadError}</td>
                </tr>
              ) : filteredChallans.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-zinc-400">
                    No delivery challans found. Click "Create Delivery Challan" to dispatch goods.
                  </td>
                </tr>
              ) : (
                filteredChallans.map((c, idx) => {
                  let parsed: any = null;
                  if (c.itemsJson) {
                    try {
                      parsed = typeof c.itemsJson === 'string' ? JSON.parse(c.itemsJson) : c.itemsJson;
                    } catch {}
                  }
                  const rowItems = parsed?.items && Array.isArray(parsed.items) ? parsed.items : [];
                  const isBilled = c.billingStatus === 'Billed';

                  return (
                    <tr key={c.id} className="hover:bg-zinc-50 transition-colors">
                      <td className="p-2.5 text-center text-zinc-400">{idx + 1}</td>
                      <td className="p-2.5 font-mono font-bold text-zinc-800">{c.challanNumber}</td>
                      <td className="p-2.5">{c.challanDate}</td>
                      <td className="p-2.5 font-medium text-zinc-800">{c.partyName}</td>
                      <td className="p-2.5">
                        {rowItems.length > 0 ? (
                          <span className="font-semibold text-zinc-800">
                            {rowItems.length} item{rowItems.length > 1 ? 's' : ''}
                          </span>
                        ) : (
                          <span className="text-zinc-400 italic">No item lines</span>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-800">
                          {c.status || 'Dispatched'}
                        </span>
                      </td>
                      <td className="p-2.5 text-center">
                        {isBilled ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 size={11} />
                            <span>Billed (Inv #{c.invoiceNumber || c.challanNumber})</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                            <Clock size={11} />
                            <span>Unbilled (Pending Bill)</span>
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Link
                            href={`/company/delivery-challans/create?edit=${encodeURIComponent(c.id)}`}
                            className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-100"
                            aria-label={`Edit delivery challan ${c.challanNumber}`}
                          >
                            <Edit3 size={12} />
                            Edit
                          </Link>
                          <button
                            type="button"
                            onClick={() => setPreviewChallan(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-300 rounded text-[11px] font-semibold transition-colors cursor-pointer"
                            title="View & Print Delivery Challan (Client copy)"
                          >
                            <Printer size={12} />
                            <span>Print / View</span>
                          </button>

                          {!isBilled ? (
                            <Link
                              href={`/company/sales/create?fromChallan=${c.challanNumber}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#420f48] hover:bg-[#5b1563] text-white rounded text-[11px] font-semibold shadow-xs transition-colors cursor-pointer"
                              title="Create Sales Bill from this Challan"
                            >
                              <FileText size={11} />
                              <span>Convert to Bill</span>
                              <ArrowRight size={11} />
                            </Link>
                          ) : (
                            <Link
                              href={`/company/sales/create?edit=${c.invoiceNumber || c.challanNumber}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded text-[11px] font-medium transition-colors cursor-pointer"
                              title="View & Edit Linked Sales Invoice"
                            >
                              <FileText size={11} />
                              <span>View Bill</span>
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {previewChallan && (() => {
        let details: {
          items?: Parameters<typeof toChallanPrintItem>[0][];
          billingAddress?: string;
          shippingAddress?: string;
          invoiceTimestamp?: string;
        } = {};
        try {
          details = JSON.parse(previewChallan.itemsJson || '{}') ?? {};
        } catch (error) {
          console.error('Failed to read challan items:', error);
        }

        return (
          <DeliveryChallanPreview
            data={{
              challanNumber: previewChallan.challanNumber,
              challanDate: previewChallan.challanDate,
              timestamp: details.invoiceTimestamp || `${previewChallan.challanDate} (IST)`,
              partyName: previewChallan.partyName,
              billingAddress: details.billingAddress || '',
              shippingAddress: details.shippingAddress || '',
              invoiceReference: previewChallan.invoiceNumber,
              status: previewChallan.status,
              items: Array.isArray(details.items) ? details.items.map(toChallanPrintItem) : [],
            }}
            onClose={() => setPreviewChallan(null)}
          />
        );
      })()}
    </div>
  );
}
