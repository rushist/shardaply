'use client';

import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import * as XLSX from 'xlsx';

interface SaleReturnItem {
  id: string;
  partyName: string;
  invoiceNumber: string;
  invoiceDate: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  invoiceAmount: number;
  dueAmount: number;
}

export default function SaleReturnsPage() {
  const [returns, setReturns] = useState<SaleReturnItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchGlobal, setSearchGlobal] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('All');
  const [partyNameFilter, setPartyNameFilter] = useState('All');
  const [dateRange] = useState('01-04-2026 - 31-03-2027');
  const [pageSize, setPageSize] = useState(150);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Add Sale Return Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [partyName, setPartyName] = useState('Counter Sales');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchReturns = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/sale-returns');
      const data = await res.json();
      if (Array.isArray(data)) {
        setReturns(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReturns();
  }, []);

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      const amt = parseFloat(amount) || 0;
      const res = await fetch('/api/sale-returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partyName,
          taxableValue: amt,
          invoiceAmount: amt,
          dueAmount: 0,
        }),
      });
      if (res.ok) {
        setShowAddModal(false);
        setAmount('');
        fetchReturns();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const dataToExport = returns.map((r) => ({
      'Party Name': r.partyName,
      'Invoice Number': r.invoiceNumber,
      'Invoice Date': r.invoiceDate,
      'Taxable Value': r.taxableValue,
      'Invoice Amount': r.invoiceAmount,
    }));
    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'SalesReturns');
    XLSX.writeFile(wb, `SalesReturns_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const filteredReturns = returns.filter((r) => {
    const matchGlobal =
      !searchGlobal ||
      r.invoiceNumber.toLowerCase().includes(searchGlobal.toLowerCase()) ||
      r.partyName.toLowerCase().includes(searchGlobal.toLowerCase());
    const matchParty =
      partyNameFilter === 'All' ? true : r.partyName === partyNameFilter;
    return matchGlobal && matchParty;
  });

  const totalTaxable = filteredReturns.reduce((acc, curr) => acc + curr.taxableValue, 0);
  const totalCgst = filteredReturns.reduce((acc, curr) => acc + curr.cgst, 0);
  const totalSgst = filteredReturns.reduce((acc, curr) => acc + curr.sgst, 0);
  const totalIgst = filteredReturns.reduce((acc, curr) => acc + curr.igst, 0);
  const totalRoundOff = filteredReturns.reduce((acc, curr) => acc + curr.roundOff, 0);
  const totalInvoice = filteredReturns.reduce((acc, curr) => acc + curr.invoiceAmount, 0);
  const totalDue = filteredReturns.reduce((acc, curr) => acc + curr.dueAmount, 0);

  const totalEntries = filteredReturns.length;
  const paginatedReturns = filteredReturns.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );
  const totalPages = Math.ceil(totalEntries / pageSize) || 1;

  return (
    <div className="p-4 space-y-3">
      {/* Top Filter & Buttons Bar (Matching Screenshot 4) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-t-md shadow-xs border border-zinc-200">
        <div className="flex flex-wrap items-center gap-2">
          {/* Global Search Input */}
          <div className="relative">
            <Search className="absolute left-2.5 top-2 text-zinc-400" size={14} />
            <input
              type="text"
              placeholder="Search..."
              value={searchGlobal}
              onChange={(e) => setSearchGlobal(e.target.value)}
              className="pl-8 pr-3 py-1 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] w-48 bg-zinc-50"
            />
          </div>

          {/* Payment Status Dropdown */}
          <select
            value={paymentStatusFilter}
            onChange={(e) => setPaymentStatusFilter(e.target.value)}
            className="px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
          >
            <option value="All">Payment Status</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Paid">Paid</option>
          </select>

          {/* Party Name Dropdown */}
          <select
            value={partyNameFilter}
            onChange={(e) => setPartyNameFilter(e.target.value)}
            className="px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
          >
            <option value="All">Party Name</option>
            <option value="Counter Sales">Counter Sales</option>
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
          {/* Sale Return + */}
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1 px-3 py-1 bg-[#420f48] hover:bg-[#53145a] text-white rounded text-xs font-semibold shadow-xs"
          >
            <span>Sale Return</span> <Plus size={13} />
          </button>

          {/* Excel Import */}
          <button className="flex items-center gap-1 px-3 py-1 bg-[#10b981] hover:bg-[#059669] text-white rounded text-xs font-semibold shadow-xs">
            <FileSpreadsheet size={13} />
            <span>Excel Import</span>
          </button>

          {/* Export */}
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1 px-3 py-1 bg-white hover:bg-zinc-50 border border-zinc-300 text-zinc-700 rounded text-xs font-semibold shadow-xs"
          >
            <Download size={13} />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Main Table with Totals Summary Bar */}
      <div className="bg-white border border-zinc-200 rounded-b-md shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[1100px]">
            <thead>
              {/* Purple Totals Summary Bar */}
              <tr className="bg-[#420f48] text-white font-semibold text-right border-b border-[#521559]">
                <th colSpan={4} className="py-1 px-2 border-r border-[#521559]"></th>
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
                  ₹{totalRoundOff.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 border-r border-[#521559] bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalInvoice.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 border-r border-[#521559] bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalDue.toFixed(2)}
                </th>
                <th className="py-1 px-2"></th>
              </tr>

              {/* Column Titles */}
              <tr className="bg-[#420f48] text-white font-semibold">
                <th className="py-2.5 px-2 text-center w-10 border-r border-[#521559]">
                  <input
                    type="checkbox"
                    checked={
                      filteredReturns.length > 0 &&
                      selectedIds.length === filteredReturns.length
                    }
                    onChange={(e) => {
                      if (e.target.checked) setSelectedIds(filteredReturns.map((i) => i.id));
                      else setSelectedIds([]);
                    }}
                    className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Party Name</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Invoice Number</th>
                <th className="py-2.5 px-3 border-r border-[#521559]">Invoice Date</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">Taxable Value</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">CGST</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">SGST</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">IGST</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">Round Off</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">Invoice Amount</th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">Due Amount</th>
                <th className="py-2.5 px-2 text-center w-16">Action</th>
              </tr>

              {/* Search Inputs Row */}
              <tr className="bg-zinc-100 border-b border-zinc-200">
                <th className="p-1 border-r border-zinc-200"></th>
                {Array.from({ length: 10 }).map((_, i) => (
                  <th key={i} className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-1.5 py-0.5 text-[10px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                ))}
                <th className="p-1"></th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={12} className="py-8 text-center text-zinc-500">
                    Loading sales returns...
                  </td>
                </tr>
              ) : paginatedReturns.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-8 text-center text-zinc-500">
                    No sales returns found.
                  </td>
                </tr>
              ) : (
                paginatedReturns.map((item, idx) => (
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
                    <td className="py-2 px-3 font-medium text-zinc-800 border-r border-zinc-100">{item.partyName}</td>
                    <td className="py-2 px-3 font-semibold text-zinc-800 border-r border-zinc-100">{item.invoiceNumber}</td>
                    <td className="py-2 px-3 text-zinc-600 border-r border-zinc-100">{item.invoiceDate}</td>
                    <td className="py-2 px-3 text-right text-zinc-700 font-mono border-r border-zinc-100">₹{item.taxableValue.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-zinc-500 font-mono border-r border-zinc-100">₹{item.cgst.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-zinc-500 font-mono border-r border-zinc-100">₹{item.sgst.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-zinc-500 font-mono border-r border-zinc-100">₹{item.igst.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-zinc-700 font-mono border-r border-zinc-100">₹{item.roundOff.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right font-bold text-zinc-800 font-mono border-r border-zinc-100">₹{item.invoiceAmount.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right font-bold text-zinc-800 font-mono border-r border-zinc-100">₹{item.dueAmount.toFixed(2)}</td>
                    <td className="py-2 px-2 text-center">
                      <div className="flex items-center justify-center gap-1.5 text-zinc-500">
                        <button title="Edit" className="hover:text-[#420f48] p-1 rounded hover:bg-zinc-100">
                          <Edit3 size={13} />
                        </button>
                        <button title="Delete" className="hover:text-rose-600 p-1 rounded hover:bg-zinc-100">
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

      {/* Add Sale Return Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md overflow-hidden border border-zinc-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200">
              <h3 className="font-bold text-sm text-[#420f48]">New Sale Return</h3>
              <button onClick={() => setShowAddModal(false)} className="text-zinc-400 hover:text-zinc-700">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateReturn} className="p-5 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-zinc-700 block mb-1">Party Name</label>
                <input
                  type="text"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  className="w-full px-3 py-1.5 border border-zinc-300 rounded"
                />
              </div>

              <div>
                <label className="font-semibold text-zinc-700 block mb-1">Return Amount (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-1.5 border border-zinc-300 rounded"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-1.5 border rounded text-zinc-600 hover:bg-zinc-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold"
                >
                  {saving ? 'Saving...' : 'Save Return'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
