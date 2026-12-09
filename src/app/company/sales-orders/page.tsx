'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Search,
  Plus,
  FileSpreadsheet,
  Download,
  Calendar,
  Sparkles,
  Edit3,
  FileText,
  SlidersHorizontal,
  X,
  CheckCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';

interface SalesOrder {
  id: string;
  orderNumber: string;
  orderDate: string;
  partyName: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  status: string;
}

export default function SalesOrdersPage() {
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showModal, setShowModal] = useState(false);

  // Form State
  const [orderNumber, setOrderNumber] = useState('');
  const [orderDate, setOrderDate] = useState('12-10-2026');
  const [partyName, setPartyName] = useState('Counter Sales');
  const [taxableValue, setTaxableValue] = useState<number>(0);
  const [status, setStatus] = useState('Pending');

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/sales-orders');
      if (res.ok) {
        const data = await res.json();
        setOrders(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    setOrderNumber(`SO-${Date.now().toString().slice(-4)}`);
  }, []);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cgst = taxableValue * 0.09;
    const sgst = taxableValue * 0.09;
    const totalAmount = taxableValue + cgst + sgst;

    try {
      const res = await fetch('/api/sales-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber,
          orderDate,
          partyName,
          taxableValue,
          cgst,
          sgst,
          igst: 0,
          totalAmount,
          status,
        }),
      });
      if (res.ok) {
        setShowModal(false);
        setTaxableValue(0);
        fetchOrders();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleExportExcel = () => {
    if (orders.length === 0) {
      alert('No sales orders to export');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(orders);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'SalesOrders');
    XLSX.writeFile(wb, `SalesOrders_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const filteredOrders = orders.filter((o) => {
    const matchSearch =
      o.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
      o.partyName.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'All' || o.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const totalAmountSum = filteredOrders.reduce((acc, o) => acc + (o.totalAmount || 0), 0);

  return (
    <div className="p-4 space-y-3">
      {/* Top Bar */}
      <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-bold text-zinc-800">Sales Orders</h2>
          <span className="px-2 py-0.5 bg-purple-50 text-[#420f48] rounded text-[11px] font-semibold border border-purple-200">
            {filteredOrders.length} Orders
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded text-xs font-semibold shadow-xs cursor-pointer"
          >
            <Plus size={13} />
            <span>Create Sales Order</span>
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
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-md border border-zinc-200 shadow-xs text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={13} className="absolute left-2.5 top-2.5 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order number, party name..."
            className="w-full pl-8 pr-3 py-1.5 border border-zinc-200 rounded text-xs focus:outline-none focus:border-[#420f48]"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-zinc-500 font-medium">Status:</span>
          {['All', 'Pending', 'Completed'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                statusFilter === st
                  ? 'bg-[#420f48] text-white'
                  : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-purple-50/60 border-b border-purple-100 text-zinc-700 font-semibold">
                <th className="p-2.5 w-12 text-center">Sr.</th>
                <th className="p-2.5">Order No</th>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Party Name</th>
                <th className="p-2.5 text-right">Taxable Value</th>
                <th className="p-2.5 text-right">CGST (9%)</th>
                <th className="p-2.5 text-right">SGST (9%)</th>
                <th className="p-2.5 text-right font-bold text-[#420f48]">Total Amount</th>
                <th className="p-2.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-600">
              {loading ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-zinc-400">
                    Loading sales orders...
                  </td>
                </tr>
              ) : filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-zinc-400">
                    No sales orders recorded yet. Click "Create Sales Order" to add one.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o, idx) => (
                  <tr key={o.id} className="hover:bg-zinc-50 transition-colors">
                    <td className="p-2.5 text-center text-zinc-400">{idx + 1}</td>
                    <td className="p-2.5 font-mono font-medium text-zinc-800">{o.orderNumber}</td>
                    <td className="p-2.5">{o.orderDate}</td>
                    <td className="p-2.5 font-medium text-zinc-800">{o.partyName}</td>
                    <td className="p-2.5 text-right font-mono">₹{o.taxableValue.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono">₹{o.cgst.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono">₹{o.sgst.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-zinc-900 bg-purple-50/20">
                      ₹{o.totalAmount.toFixed(2)}
                    </td>
                    <td className="p-2.5 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          o.status === 'Completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredOrders.length > 0 && (
              <tfoot className="bg-purple-100/60 font-bold text-zinc-900 border-t-2 border-purple-300">
                <tr>
                  <td colSpan={7} className="p-2.5 text-right uppercase text-[11px]">
                    Total Order Value:
                  </td>
                  <td className="p-2.5 text-right font-mono text-[#420f48] text-xs">
                    ₹{totalAmountSum.toFixed(2)}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Create Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-4 py-3 bg-[#420f48] text-white flex items-center justify-between">
              <h3 className="font-bold text-xs uppercase tracking-wider">New Sales Order</h3>
              <button onClick={() => setShowModal(false)} className="text-white/80 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Order Number</label>
                <input
                  type="text"
                  required
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  className="w-full border border-zinc-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-[#420f48]"
                />
              </div>
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Order Date</label>
                <input
                  type="text"
                  required
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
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
                <label className="block text-zinc-700 font-medium mb-1">Taxable Order Amount (₹)</label>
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
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full border border-zinc-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-[#420f48]"
                >
                  <option value="Pending">Pending</option>
                  <option value="Completed">Completed</option>
                </select>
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
                  Save Sales Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
