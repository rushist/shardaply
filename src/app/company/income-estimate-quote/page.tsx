'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  Plus,
  FileSpreadsheet,
  Download,
  Calendar,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  X,
  Edit3,
  Trash2,
  Eye,
  Printer,
  ArrowRightCircle,
  FileText,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { getPrintedItemName } from '@/lib/hsn';

interface EstimateItem {
  id: string;
  title?: string | null;
  partyName: string;
  gstin?: string | null;
  documentNumber: string;
  documentDate: string;
  validFor?: string | null;
  billingAddress?: string | null;
  shippingAddress?: string | null;
  creditPeriod?: string | null;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  roundOff: number;
  totalAmount: number;
  status: string;
  user?: string | null;
  invoiceTime?: string | null;
  itemsJson?: string | null;
  termsConditions?: string | null;
}

export default function EstimateQuotePage() {
  const router = useRouter();
  const [estimates, setEstimates] = useState<EstimateItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchGlobal, setSearchGlobal] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [partyNameFilter, setPartyNameFilter] = useState('All');
  const [dateRange] = useState('01-04-2026 - 31-03-2027');
  const [pageSize, setPageSize] = useState(150);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Preview Modal
  const [previewItem, setPreviewItem] = useState<EstimateItem | null>(null);

  const fetchEstimates = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/estimates');
      const data = await res.json();
      if (Array.isArray(data)) {
        setEstimates(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEstimates();
  }, []);

  const handleDeleteEstimate = async (id: string, docNo: string) => {
    if (!confirm(`Are you sure you want to delete quotation ${docNo}?`)) return;
    try {
      const res = await fetch(`/api/estimates?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        setEstimates((prev) => prev.filter((item) => item.id !== id));
      } else {
        alert('Failed to delete quotation');
      }
    } catch (err) {
      console.error(err);
      alert('Error deleting quotation');
    }
  };

  const handleConvertToSale = (item: EstimateItem) => {
    let lineItems: any[] = [];
    let billingAddr = item.billingAddress || '';
    let shippingAddr = item.shippingAddress || '';
    let terms = item.termsConditions || '';

    if (item.itemsJson) {
      try {
        const parsed = JSON.parse(item.itemsJson);
        if (Array.isArray(parsed.items)) lineItems = parsed.items;
        else if (Array.isArray(parsed)) lineItems = parsed;
        if (parsed.billingAddress && !billingAddr) billingAddr = parsed.billingAddress;
        if (parsed.shippingAddress && !shippingAddr) shippingAddr = parsed.shippingAddress;
        if (parsed.termsConditions && !terms) terms = parsed.termsConditions;
      } catch (e) {
        console.error('Error parsing itemsJson for conversion:', e);
      }
    }

    if (lineItems.length === 0) {
      lineItems = [
        {
          id: String(Date.now()),
          itemId: '',
          itemName: item.title || 'Quotation Goods / Materials',
          hsnCode: '',
          quantity: 1,
          unitPrice: item.taxableValue,
          priceOfQuantity: item.taxableValue,
          discountAmount: 0,
          discountValue: 0,
          discountType: 'percentage',
          gstRate:
            item.taxableValue > 0
              ? Math.round(((item.cgst + item.sgst + item.igst) / item.taxableValue) * 100)
              : 18,
          total: item.totalAmount,
        },
      ];
    }

    const payload = {
      fromEstimateDocNo: item.documentNumber,
      partyName: item.partyName,
      billingAddress: billingAddr,
      shippingAddress: shippingAddr,
      termsConditions: terms,
      lineItems,
    };

    try {
      sessionStorage.setItem('convert_estimate_to_sale', JSON.stringify(payload));
      router.push('/company/sales/create?fromEstimate=true');
    } catch (err) {
      console.error('Error saving estimate conversion data:', err);
      router.push(`/company/sales/create?fromEstimate=${item.documentNumber}`);
    }
  };

  const handleExportExcel = () => {
    const dataToExport = estimates.map((e) => ({
      Title: e.title || '',
      'Party Name': e.partyName,
      GSTIN: e.gstin || '',
      'Document Number': e.documentNumber,
      'Document Date': e.documentDate,
      'Total Amount': e.totalAmount,
      Status: e.status,
    }));
    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Estimates');
    XLSX.writeFile(wb, `Estimates_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const filteredEstimates = estimates.filter((e) => {
    const matchGlobal =
      !searchGlobal ||
      e.documentNumber.toLowerCase().includes(searchGlobal.toLowerCase()) ||
      e.partyName.toLowerCase().includes(searchGlobal.toLowerCase()) ||
      (e.title && e.title.toLowerCase().includes(searchGlobal.toLowerCase()));
    const matchStatus = statusFilter === 'All' ? true : e.status === statusFilter;
    const matchParty = partyNameFilter === 'All' ? true : e.partyName === partyNameFilter;
    return matchGlobal && matchStatus && matchParty;
  });

  const totalTaxable = filteredEstimates.reduce((acc, curr) => acc + curr.taxableValue, 0);
  const totalCgst = filteredEstimates.reduce((acc, curr) => acc + curr.cgst, 0);
  const totalSgst = filteredEstimates.reduce((acc, curr) => acc + curr.sgst, 0);
  const totalIgst = filteredEstimates.reduce((acc, curr) => acc + curr.igst, 0);
  const totalCess = filteredEstimates.reduce((acc, curr) => acc + curr.cess, 0);
  const totalRoundOff = filteredEstimates.reduce((acc, curr) => acc + curr.roundOff, 0);
  const totalAmount = filteredEstimates.reduce((acc, curr) => acc + curr.totalAmount, 0);

  const totalEntries = filteredEstimates.length;
  const paginatedEstimates = filteredEstimates.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );
  const totalPages = Math.ceil(totalEntries / pageSize) || 1;

  // Extract parsed preview lines if preview modal is open
  const previewLines: any[] = (() => {
    if (!previewItem) return [];
    if (previewItem.itemsJson) {
      try {
        const parsed = JSON.parse(previewItem.itemsJson);
        const list = Array.isArray(parsed.items)
          ? parsed.items
          : Array.isArray(parsed)
          ? parsed
          : [];
        if (list.length > 0) return list;
      } catch (e) {}
    }
    return [
      {
        id: '1',
        itemName: previewItem.title || 'Quotation Goods / Materials',
        hsnCode: '',
        quantity: 1,
        uom: 'PCS',
        rate: previewItem.taxableValue,
        discountPct: 0,
        taxableValue: previewItem.taxableValue,
        gstRate:
          previewItem.taxableValue > 0
            ? Math.round(
                ((previewItem.cgst + previewItem.sgst + previewItem.igst) /
                  previewItem.taxableValue) *
                  100
              )
            : 18,
        total: previewItem.totalAmount,
      },
    ];
  })();

  const previewTotalQuantity = previewLines.reduce(
    (acc, l) => acc + Number(l.quantity || 0),
    0
  );
  const previewTotalSqft = previewLines.reduce(
    (acc, l) => acc + (l.hasDimensions ? Number(l.totalSqft || 0) : 0),
    0
  );

  return (
    <div className="p-4 space-y-3">
      {/* Top Filter & Buttons Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-t-md shadow-xs border border-zinc-200">
        <div className="flex flex-wrap items-center gap-2">
          {/* Global Search Input */}
          <div className="relative">
            <Search className="absolute left-2.5 top-2 text-zinc-400" size={14} />
            <input
              type="text"
              placeholder="Search quotes..."
              value={searchGlobal}
              onChange={(e) => setSearchGlobal(e.target.value)}
              className="pl-8 pr-3 py-1 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] w-48 bg-zinc-50"
            />
          </div>

          {/* Status Dropdown */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
          >
            <option value="All">Status: All</option>
            <option value="Pending">Pending</option>
            <option value="Accepted">Accepted</option>
            <option value="Rejected">Rejected</option>
          </select>

          {/* Party Name Dropdown */}
          <select
            value={partyNameFilter}
            onChange={(e) => setPartyNameFilter(e.target.value)}
            className="px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
          >
            <option value="All">Party Name: All</option>
            <option value="Counter Sales">Counter Sales</option>
            {Array.from(new Set(estimates.map((e) => e.partyName)))
              .filter((name) => name !== 'Counter Sales')
              .map((pName) => (
                <option key={pName} value={pName}>
                  {pName}
                </option>
              ))}
          </select>

          {/* Date Range Picker Pill */}
          <div className="flex items-center gap-1.5 px-3 py-1 text-xs border border-zinc-300 rounded bg-white text-zinc-700 font-medium">
            <Calendar size={13} className="text-zinc-500" />
            <span>{dateRange}</span>
          </div>

          {/* Column Selector */}
          <button className="flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-zinc-50 text-[#420f48] border border-[#420f48] rounded text-xs font-semibold shadow-xs">
            <SlidersHorizontal size={12} />
            <span>Column Selector</span>
          </button>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {/* Estimate / Quote + (Directly links to single-row create page) */}
          <Link
            href="/company/income-estimate-quote/create"
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#420f48] hover:bg-[#53145a] text-white rounded text-xs font-bold shadow-xs transition-colors"
          >
            <span>Estimate / Quote</span>
            <Plus size={14} />
          </Link>

          {/* Excel Import */}
          <button className="flex items-center gap-1 px-3 py-1.5 bg-[#10b981] hover:bg-[#059669] text-white rounded text-xs font-semibold shadow-xs">
            <FileSpreadsheet size={13} />
            <span>Excel Import</span>
          </button>

          {/* Export */}
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1 px-3 py-1.5 bg-white hover:bg-zinc-50 border border-zinc-300 text-zinc-700 rounded text-xs font-semibold shadow-xs"
          >
            <Download size={13} />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Main Table with Purple Totals Summary Bar */}
      <div className="bg-white border border-zinc-200 rounded-b-md shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[1550px]">
            <thead>
              {/* Purple Totals Summary Bar */}
              <tr className="bg-[#420f48] text-white font-semibold text-right border-b border-[#521559]">
                <th colSpan={10} className="py-1 px-2 border-r border-[#521559]"></th>
                <th className="py-1.5 px-3 border-r border-[#521559] bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalTaxable.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 border-r border-[#521559] bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalCgst.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 border-r border-[#521559] bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalSgst.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 border-r border-[#521559] bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalIgst.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 border-r border-[#521559] bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalCess.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 border-r border-[#521559] bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalRoundOff.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 border-r border-[#521559] bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalAmount.toFixed(2)}
                </th>
                <th colSpan={3} className="py-1 px-2"></th>
              </tr>

              {/* Column Titles */}
              <tr className="bg-[#420f48] text-white font-semibold">
                <th className="py-2.5 px-2 text-center w-10 border-r border-[#521559]">
                  <input
                    type="checkbox"
                    checked={
                      filteredEstimates.length > 0 &&
                      selectedIds.length === filteredEstimates.length
                    }
                    onChange={(e) => {
                      if (e.target.checked) setSelectedIds(filteredEstimates.map((i) => i.id));
                      else setSelectedIds([]);
                    }}
                    className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Title / Subject</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Party Name</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">GSTIN</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Document No</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Date &amp; Time</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Valid For</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Billing Address</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Shipping Address</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Credit Period</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">Taxable Value</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">CGST</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">SGST</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">IGST</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">CESS</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">Round Off</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">Total Amount</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Status</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">User</th>
                <th className="py-2.5 px-2 text-center w-28">Actions</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={20} className="py-12 text-center text-zinc-500">
                    Loading estimates and quotations...
                  </td>
                </tr>
              ) : paginatedEstimates.length === 0 ? (
                <tr>
                  <td colSpan={20} className="py-12 text-center text-zinc-500">
                    No estimates or quotations found. Click{' '}
                    <Link
                      href="/company/income-estimate-quote/create"
                      className="text-[#420f48] font-bold underline"
                    >
                      Estimate / Quote +
                    </Link>{' '}
                    to create one.
                  </td>
                </tr>
              ) : (
                paginatedEstimates.map((item, idx) => (
                  <tr
                    key={item.id}
                    className={`border-b border-zinc-200 hover:bg-purple-50/40 transition-colors ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-[#fafafa]'
                    }`}
                  >
                    <td className="py-2 px-2 text-center border-r border-zinc-100">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={() => {
                          setSelectedIds((prev) =>
                            prev.includes(item.id)
                              ? prev.filter((id) => id !== item.id)
                              : [...prev, item.id]
                          );
                        }}
                        className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-3 text-zinc-700 border-r border-zinc-100 font-medium">
                      {item.title || '—'}
                    </td>
                    <td className="py-2 px-3 font-bold text-zinc-800 border-r border-zinc-100">
                      {item.partyName}
                    </td>
                    <td className="py-2 px-3 text-zinc-500 font-mono text-[11px] border-r border-zinc-100">
                      {item.gstin || '—'}
                    </td>
                    <td className="py-2 px-3 font-semibold text-zinc-800 border-r border-zinc-100">
                      {item.documentNumber}
                    </td>
                    <td className="py-2 px-3 text-zinc-600 border-r border-zinc-100 font-mono text-[11px]">
                      <div>{item.documentDate}</div>
                      {item.invoiceTime && (
                        <div className="text-[10px] text-zinc-400">{item.invoiceTime}</div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-zinc-500 border-r border-zinc-100">
                      {item.validFor || '30 Days'}
                    </td>
                    <td className="py-2 px-3 text-zinc-500 border-r border-zinc-100 truncate max-w-[140px]">
                      {item.billingAddress || '—'}
                    </td>
                    <td className="py-2 px-3 text-zinc-500 border-r border-zinc-100 truncate max-w-[140px]">
                      {item.shippingAddress || '—'}
                    </td>
                    <td className="py-2 px-3 text-zinc-500 border-r border-zinc-100">
                      {item.creditPeriod || '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-zinc-700 font-mono border-r border-zinc-100">
                      ₹{item.taxableValue.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right text-zinc-500 font-mono border-r border-zinc-100">
                      ₹{item.cgst.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right text-zinc-500 font-mono border-r border-zinc-100">
                      ₹{item.sgst.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right text-zinc-500 font-mono border-r border-zinc-100">
                      ₹{item.igst.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right text-zinc-500 font-mono border-r border-zinc-100">
                      ₹{item.cess.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right text-zinc-700 font-mono border-r border-zinc-100">
                      ₹{item.roundOff.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right font-black text-zinc-900 font-mono border-r border-zinc-100">
                      ₹{item.totalAmount.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-zinc-700 border-r border-zinc-100">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                        {item.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-zinc-500 border-r border-zinc-100">
                      {item.user || 'Admin'}
                    </td>
                    {/* Action Column */}
                    <td className="py-2 px-2 text-center">
                      <div className="flex items-center justify-center gap-1.5 text-zinc-500">
                        {/* View / Print Preview Modal */}
                        <button
                          type="button"
                          title="View / Print Quotation"
                          onClick={() => setPreviewItem(item)}
                          className="hover:text-[#420f48] p-1 rounded hover:bg-purple-50 transition-colors"
                        >
                          <Eye size={14} />
                        </button>

                        {/* Convert to Sale Bill */}
                        <button
                          type="button"
                          title="Convert to Sale Bill"
                          onClick={() => handleConvertToSale(item)}
                          className="hover:text-emerald-700 p-1 rounded hover:bg-emerald-50 transition-colors"
                        >
                          <ArrowRightCircle size={14} className="text-emerald-600" />
                        </button>

                        {/* Edit Link */}
                        <Link
                          href={`/company/income-estimate-quote/create?id=${item.id}`}
                          title="Edit Quotation"
                          className="hover:text-[#420f48] p-1 rounded hover:bg-zinc-100 transition-colors"
                        >
                          <Edit3 size={13} />
                        </Link>

                        {/* Delete Button */}
                        <button
                          type="button"
                          title="Delete"
                          onClick={() => handleDeleteEstimate(item.id, item.documentNumber)}
                          className="hover:text-rose-600 p-1 rounded hover:bg-zinc-100 transition-colors"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white border-t border-zinc-200 text-xs text-zinc-600">
          <div className="flex items-center gap-2">
            <span>Show</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="border border-zinc-300 rounded px-2 py-1 bg-white focus:outline-none focus:border-[#420f48]"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={150}>150</option>
            </select>
            <span>
              Showing {totalEntries === 0 ? 0 : (currentPage - 1) * pageSize + 1} to{' '}
              {Math.min(currentPage * pageSize, totalEntries)} of {totalEntries} results
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="p-1.5 border border-zinc-300 rounded hover:bg-zinc-100 disabled:opacity-40"
            >
              <ChevronLeft size={13} />
            </button>
            <span className="px-2.5 py-1 bg-[#420f48] text-white rounded font-semibold text-xs">
              {currentPage}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="p-1.5 border border-zinc-300 rounded hover:bg-zinc-100 disabled:opacity-40"
            >
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Professional Corporate Black & White Printable Quotation Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-4xl overflow-hidden my-6 border border-zinc-300">
            {/* Header Toolbar */}
            <div className="px-5 py-3 bg-[#420f48] text-white flex items-center justify-between print:hidden">
              <div className="flex items-center gap-2">
                <Printer size={16} />
                <h3 className="font-bold text-sm tracking-wide">
                  Estimate / Quotation Preview ({previewItem.documentNumber})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleConvertToSale(previewItem)}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold cursor-pointer transition-colors flex items-center gap-1 shadow-xs"
                >
                  <ArrowRightCircle size={13} />
                  <span>Convert to Sale Bill</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1 bg-white hover:bg-zinc-100 text-[#420f48] rounded text-xs font-bold cursor-pointer transition-colors flex items-center gap-1 shadow-xs"
                >
                  <Printer size={13} />
                  <span>Print Document</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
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
                      <span className="font-bold text-xs">{previewItem.documentNumber}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-bold font-sans">Quote Date:</span>
                      <span>{previewItem.documentDate}</span>
                    </div>
                    {previewItem.invoiceTime && (
                      <div className="flex justify-between">
                        <span className="font-bold font-sans">Time (IST):</span>
                        <span>{previewItem.invoiceTime}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-zinc-700 font-sans">Validity:</span>
                      <span className="font-bold">{previewItem.validFor || '30 Days'}</span>
                    </div>
                    {previewItem.title && (
                      <div className="flex justify-between text-[10px]">
                        <span className="text-zinc-700 font-sans">Subject:</span>
                        <span className="font-medium truncate max-w-[140px]">{previewItem.title}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Client Details (Consignee / Delivery site section removed) */}
                <div className="border-b border-black p-2.5 space-y-0.5">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-600 block">
                    Quotation Prepared For:
                  </span>
                  <p className="font-bold text-[12px] uppercase">{previewItem.partyName}</p>
                  <p className="text-[10px] whitespace-pre-line text-zinc-800">
                    {previewItem.billingAddress || 'Local Client Site / Store'}
                  </p>
                  {previewItem.gstin && (
                    <p className="text-[9.5px] font-mono">
                      <span className="font-sans font-semibold">GSTIN:</span> {previewItem.gstin}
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
                      {previewLines.map((line, idx) => {
                        const hasDims = Boolean(line.hasDimensions && line.length && line.width);
                        const dimStr = hasDims
                          ? `${line.length}${line.dimUnit === 'inch' ? '″' : '′'} × ${line.width}${line.dimUnit === 'inch' ? '″' : '′'}`
                          : '—';
                        return (
                          <tr key={line.id || idx} className="border-b border-black">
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
                              {line.hasDimensions && line.totalSqft ? `${Number(line.totalSqft).toFixed(2)}` : '—'}
                            </td>
                            <td className="py-1.5 px-2 text-right border-r border-black font-mono">
                              {Number(line.rate || line.unitPrice || 0).toFixed(2)}
                            </td>
                            <td className="py-1.5 px-2 text-center border-r border-black font-mono text-[9px]">
                              {Number(line.discountPct || line.discountValue || 0) > 0
                                ? `${line.discountPct || line.discountValue}%`
                                : '—'}
                            </td>
                            <td className="py-1.5 px-2 text-right border-r border-black font-mono font-semibold">
                              {Number(line.taxableValue || line.priceOfQuantity || 0).toFixed(2)}
                            </td>
                            <td className="py-1.5 px-1.5 text-center border-r border-black font-mono text-[9px]">
                              {line.gstRate ?? 18}%
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono font-bold">
                              {Number(line.total || 0).toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {/* Totals Row */}
                    <tfoot>
                      <tr className="bg-zinc-100 font-bold border-b border-black">
                        <td colSpan={4} className="py-1 px-3 text-right border-r border-black uppercase text-[9.5px]">
                          Total Quantity &amp; Area:
                        </td>
                        <td className="py-1 px-2 text-right border-r border-black font-mono">
                          {previewTotalQuantity}
                        </td>
                        <td className="py-1 px-2 text-right border-r border-black font-mono">
                          {previewTotalSqft > 0 ? `${previewTotalSqft.toFixed(2)} SQF` : '—'}
                        </td>
                        <td colSpan={2} className="py-1 px-2 text-right border-r border-black uppercase text-[9.5px]">
                          Taxable:
                        </td>
                        <td className="py-1 px-2 text-right border-r border-black font-mono">
                          ₹{previewItem.taxableValue.toFixed(2)}
                        </td>
                        <td className="py-1 px-1.5 text-center border-r border-black text-[9px]">
                          Total:
                        </td>
                        <td className="py-1 px-2 text-right font-mono font-black text-[11px]">
                          ₹{previewItem.totalAmount.toFixed(2)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* 5. Bank Details, Terms & Authorized Signatory */}
                <div className="grid grid-cols-12">
                  <div className="col-span-7 border-r border-black p-2.5 space-y-2">
                    <div>
                      <h4 className="font-bold text-[9.5px] uppercase tracking-wider mb-0.5 text-zinc-800">
                        Bank Payment Particulars:
                      </h4>
                      <p className="text-[10px] font-mono leading-snug">
                        <span className="font-sans font-semibold">Bank:</span> HDFC Bank Ltd &nbsp;|&nbsp;
                        <span className="font-sans font-semibold"> Branch:</span> Nandurbar Main Branch<br />
                        <span className="font-sans font-semibold">A/C No:</span> 50200088991122 &nbsp;|&nbsp;
                        <span className="font-sans font-semibold"> IFSC:</span> HDFC0001234
                      </p>
                    </div>

                    <div>
                      <h4 className="font-bold text-[9.5px] uppercase tracking-wider mb-0.5 text-zinc-800">
                        Terms &amp; Conditions:
                      </h4>
                      <p className="text-[9.5px] text-zinc-800 whitespace-pre-line leading-relaxed font-sans">
                        {previewItem.termsConditions ||
                          '1. Rates quoted are valid for 30 days from quote date.\n2. 50% advance with order confirmation, balance prior to dispatch.\n3. Goods once sold will not be taken back.\n4. Subject to Nandurbar jurisdiction only.'}
                      </p>
                    </div>
                  </div>

                  <div className="col-span-5 p-2.5 flex flex-col justify-between text-right">
                    <div className="space-y-1">
                      <p className="text-[9.5px] text-zinc-600 font-sans">For</p>
                      <p className="font-black text-[12px] uppercase tracking-wide">
                        SHRI SHARDA TRADERS
                      </p>
                    </div>

                    <div className="pt-8">
                      <div className="inline-block border-t border-black pt-1 px-4 text-center">
                        <p className="font-bold text-[10px]">Authorized Signatory</p>
                        <p className="text-[8.5px] text-zinc-500 font-mono">Proprietor / Partner</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
