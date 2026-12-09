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

interface CreditNote {
  id: string;
  creditNoteNumber: string;
  creditNoteDate: string;
  partyName: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  invoiceAmount: number;
  dueAmount: number;
}

export default function CreditNotesPage() {
  const [notes, setNotes] = useState<CreditNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);

  // Form State
  const [creditNoteNumber, setCreditNoteNumber] = useState('');
  const [creditNoteDate, setCreditNoteDate] = useState('12-10-2026');
  const [partyName, setPartyName] = useState('Counter Sales');
  const [taxableValue, setTaxableValue] = useState<number>(0);

  const fetchNotes = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/credit-notes');
      if (res.ok) {
        const data = await res.json();
        setNotes(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotes();
    setCreditNoteNumber(`CN-${Date.now().toString().slice(-4)}`);
  }, []);

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cgst = taxableValue * 0.09;
    const sgst = taxableValue * 0.09;
    const invoiceAmount = taxableValue + cgst + sgst;

    try {
      const res = await fetch('/api/credit-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creditNoteNumber,
          creditNoteDate,
          partyName,
          taxableValue,
          cgst,
          sgst,
          igst: 0,
          roundOff: 0,
          invoiceAmount,
          dueAmount: invoiceAmount,
        }),
      });
      if (res.ok) {
        setShowModal(false);
        setTaxableValue(0);
        fetchNotes();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleExportExcel = () => {
    if (notes.length === 0) {
      alert('No credit notes to export');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(notes);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CreditNotes');
    XLSX.writeFile(wb, `CreditNotes_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const filteredNotes = notes.filter((n) =>
    n.creditNoteNumber.toLowerCase().includes(search.toLowerCase()) ||
    n.partyName.toLowerCase().includes(search.toLowerCase())
  );

  const totalSum = filteredNotes.reduce((acc, n) => acc + (n.invoiceAmount || 0), 0);

  return (
    <div className="p-4 space-y-3">
      {/* Top Bar */}
      <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-bold text-zinc-800">Credit Notes</h2>
          <span className="px-2 py-0.5 bg-purple-50 text-[#420f48] rounded text-[11px] font-semibold border border-purple-200">
            {filteredNotes.length} Notes
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded text-xs font-semibold shadow-xs cursor-pointer"
          >
            <Plus size={13} />
            <span>Create Credit Note</span>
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
            placeholder="Search credit note number, party name..."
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
                <th className="p-2.5">Credit Note No</th>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Party Name</th>
                <th className="p-2.5 text-right">Taxable Value</th>
                <th className="p-2.5 text-right">CGST</th>
                <th className="p-2.5 text-right">SGST</th>
                <th className="p-2.5 text-right font-bold text-[#420f48]">Note Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-600">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-zinc-400">
                    Loading credit notes...
                  </td>
                </tr>
              ) : filteredNotes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-zinc-400">
                    No credit notes recorded yet. Click "Create Credit Note" to add one.
                  </td>
                </tr>
              ) : (
                filteredNotes.map((n, idx) => (
                  <tr key={n.id} className="hover:bg-zinc-50 transition-colors">
                    <td className="p-2.5 text-center text-zinc-400">{idx + 1}</td>
                    <td className="p-2.5 font-mono font-medium text-zinc-800">{n.creditNoteNumber}</td>
                    <td className="p-2.5">{n.creditNoteDate}</td>
                    <td className="p-2.5 font-medium text-zinc-800">{n.partyName}</td>
                    <td className="p-2.5 text-right font-mono">₹{n.taxableValue.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono">₹{n.cgst.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono">₹{n.sgst.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-zinc-900 bg-purple-50/20">
                      ₹{n.invoiceAmount.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredNotes.length > 0 && (
              <tfoot className="bg-purple-100/60 font-bold text-zinc-900 border-t-2 border-purple-300">
                <tr>
                  <td colSpan={7} className="p-2.5 text-right uppercase text-[11px]">
                    Total Credit Amount:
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
              <h3 className="font-bold text-xs uppercase tracking-wider">New Credit Note</h3>
              <button onClick={() => setShowModal(false)} className="text-white/80 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateNote} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Credit Note Number</label>
                <input
                  type="text"
                  required
                  value={creditNoteNumber}
                  onChange={(e) => setCreditNoteNumber(e.target.value)}
                  className="w-full border border-zinc-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-[#420f48]"
                />
              </div>
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Date</label>
                <input
                  type="text"
                  required
                  value={creditNoteDate}
                  onChange={(e) => setCreditNoteDate(e.target.value)}
                  className="w-full border border-zinc-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-[#420f48]"
                />
              </div>
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Party / Customer Name</label>
                <input
                  type="text"
                  required
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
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
                  Save Credit Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
