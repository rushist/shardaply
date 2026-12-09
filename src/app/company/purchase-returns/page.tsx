'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Search,
  Plus,
  FileSpreadsheet,
  Download,
  Calendar,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';

interface PurchaseReturn {
  id: string;
  returnNumber: string;
  returnDate: string;
  supplierName: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
}

export default function PurchaseReturnsPage() {
  const [returns, setReturns] = useState<PurchaseReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);

  // Form State
  const [returnNumber, setReturnNumber] = useState('');
  const [returnDate, setReturnDate] = useState('12-10-2026');
  const [supplierName, setSupplierName] = useState('General Supplier');
  const [taxableValue, setTaxableValue] = useState<number>(0);

  const fetchReturns = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/purchase-returns');
      if (res.ok) {
        const data = await res.json();
        setReturns(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReturns();
    setReturnNumber(`PR-${Date.now().toString().slice(-4)}`);
  }, []);

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    const cgst = taxableValue * 0.09;
    const sgst = taxableValue * 0.09;
    const totalAmount = taxableValue + cgst + sgst;

    try {
      const res = await fetch('/api/purchase-returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          returnNumber,
          returnDate,
          supplierName,
          taxableValue,
          cgst,
          sgst,
          igst: 0,
          totalAmount,
        }),
      });
      if (res.ok) {
        setShowModal(false);
        setTaxableValue(0);
        fetchReturns();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleExportExcel = () => {
    if (returns.length === 0) {
      alert('No purchase returns to export');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(returns);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'PurchaseReturns');
    XLSX.writeFile(wb, `PurchaseReturns_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const filteredReturns = returns.filter((r) =>
    r.returnNumber.toLowerCase().includes(search.toLowerCase()) ||
    r.supplierName.toLowerCase().includes(search.toLowerCase())
  );

  const totalSum = filteredReturns.reduce((acc, r) => acc + (r.totalAmount || 0), 0);

  return (
    <div className="p-4 space-y-3">
      {/* Top Bar */}
      <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-bold text-zinc-800">Purchase Returns (Outward Returns)</h2>
          <span className="px-2 py-0.5 bg-purple-50 text-[#420f48] rounded text-[11px] font-semibold border border-purple-200">
            {filteredReturns.length} Returns
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded text-xs font-semibold shadow-xs cursor-pointer"
          >
            <Plus size={13} />
            <span>Create Purchase Return</span>
          </button>
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold shadow-xs cursor-pointer"
          >
            <FileSpreadsheet size={13} />
            <span>Excel</span>
          </button>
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
            placeholder="Search return number, supplier name..."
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
                <th className="p-2.5">Return No</th>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Supplier Name</th>
                <th className="p-2.5 text-right">Taxable Value</th>
                <th className="p-2.5 text-right">CGST</th>
                <th className="p-2.5 text-right">SGST</th>
                <th className="p-2.5 text-right font-bold text-[#420f48]">Return Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-600">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-zinc-400">
                    Loading purchase returns...
                  </td>
                </tr>
              ) : filteredReturns.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-zinc-400">
                    No purchase returns recorded yet. Click "Create Purchase Return" to add one.
                  </td>
                </tr>
              ) : (
                filteredReturns.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-zinc-50 transition-colors">
                    <td className="p-2.5 text-center text-zinc-400">{idx + 1}</td>
                    <td className="p-2.5 font-mono font-medium text-zinc-800">{r.returnNumber}</td>
                    <td className="p-2.5">{r.returnDate}</td>
                    <td className="p-2.5 font-medium text-zinc-800">{r.supplierName}</td>
                    <td className="p-2.5 text-right font-mono">₹{r.taxableValue.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono">₹{r.cgst.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono">₹{r.sgst.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-zinc-900 bg-purple-50/20">
                      ₹{r.totalAmount.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredReturns.length > 0 && (
              <tfoot className="bg-purple-100/60 font-bold text-zinc-900 border-t-2 border-purple-300">
                <tr>
                  <td colSpan={7} className="p-2.5 text-right uppercase text-[11px]">
                    Total Return Value:
                  </td>
                  <td className="p-2.5 text-right font-mono text-[#420f48] text-xs">
                    ₹{totalSum.toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-[#420f48] text-white flex items-center justify-between">
              <h3 className="font-bold text-xs uppercase tracking-wider">New Purchase Return</h3>
              <button onClick={() => setShowModal(false)} className="text-white/80 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateReturn} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Return Number</label>
                <input
                  type="text"
                  required
                  value={returnNumber}
                  onChange={(e) => setReturnNumber(e.target.value)}
                  className="w-full border border-zinc-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-[#420f48]"
                />
              </div>
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Date</label>
                <input
                  type="text"
                  required
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  className="w-full border border-zinc-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-[#420f48]"
                />
              </div>
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Supplier Name</label>
                <input
                  type="text"
                  required
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="w-full border border-zinc-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-[#420f48]"
                />
              </div>
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Taxable Amount (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={taxableValue || ''}
                  onChange={(e) => setTaxableValue(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="w-full border border-zinc-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-[#420f48]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-1.5 text-zinc-600 hover:bg-zinc-100 rounded border border-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold cursor-pointer shadow-xs"
                >
                  Save Purchase Return
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
