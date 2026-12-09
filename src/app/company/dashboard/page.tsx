'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSyncRefresh } from '@/lib/useSyncRefresh';
import {
  TrendingUp,
  TrendingDown,
  CreditCard,
  Building,
  ArrowUpRight,
  ArrowDownRight,
  ChevronDown,
  Plus,
  Boxes,
  Receipt,
  PackagePlus,
  ShoppingCart,
  FileText,
  Truck,
} from 'lucide-react';

export default function DashboardPage() {
  const syncVersion = useSyncRefresh();
  const [metrics, setMetrics] = useState({
    periods: {} as Record<string, Record<string, number>>,
    sales: 0,
    purchases: 0,
    receivables: 0,
    payables: 0,
    cashBank: 0,
    topSelling: [] as { sr: number; name: string; qty: string }[],
    leastSelling: [] as { sr: number; name: string; qty: string }[],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadDashboard() {
      try {
        const res = await fetch('/api/dashboard');
        const data = await res.json();
        if (data && !data.error) {
          setMetrics(data);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadDashboard();
  }, [syncVersion]);

  const periodColumns = ['thisMonth', 'lastMonth', 'thisQtr', 'lastQtr', 'thisYear'] as const;
  const plData = [
    { name: 'Sales', field: 'sales' }, { name: 'Purchase', field: 'purchases' },
    { name: 'Direct Income', field: 'directIncomes' }, { name: 'Direct Expense', field: 'directExpenses' },
    { name: 'Indirect Expense', field: 'indirectExpenses' }, { name: 'Indirect Income', field: 'indirectIncomes' },
    { name: 'Change Of Stock', field: 'stockChange' }, { name: 'Net Profit', field: 'netProfit', isBold: true },
  ].map(row => ({ ...row, ...Object.fromEntries(periodColumns.map(column => {
    const values = metrics.periods?.[column] || {};
    const amount = row.field === 'stockChange' ? (values.closingStock || 0) - (values.openingStock || 0) : values[row.field] || 0;
    return [column, `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`];
  })) as Record<(typeof periodColumns)[number], string> }));

  return (
    <div className="p-4 space-y-4">
      {/* Quick Action Buttons Below Dashboard Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-md border border-zinc-200 shadow-xs">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
            Quick Actions
          </span>
          <span className="text-zinc-300">|</span>
          <span className="text-xs text-zinc-600 font-medium">Frequent Operations</span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Items (+) */}
          <div className="inline-flex items-center bg-amber-600 hover:bg-amber-700 text-white rounded font-medium text-xs shadow-xs transition-colors overflow-hidden">
            <Link
              href="/company/item-master"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 hover:bg-black/10 transition-colors"
            >
              <Boxes size={14} />
              <span>Items</span>
            </Link>
            <div className="border-l border-white/30 h-4 my-auto" />
            <Link
              href="/company/item-master/create"
              title="Add New Item"
              className="px-2 py-1.5 hover:bg-black/10 transition-colors flex items-center justify-center"
            >
              <Plus size={13} />
            </Link>
          </div>

          {/* Sales (+) */}
          <div className="inline-flex items-center bg-[#420f48] hover:bg-[#52135a] text-white rounded font-medium text-xs shadow-xs transition-colors overflow-hidden">
            <Link
              href="/company/sales"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 hover:bg-black/10 transition-colors"
            >
              <Receipt size={14} />
              <span>Sales</span>
            </Link>
            <div className="border-l border-white/30 h-4 my-auto" />
            <Link
              href="/company/sales/create"
              title="Create Sale Bill"
              className="px-2 py-1.5 hover:bg-black/10 transition-colors flex items-center justify-center"
            >
              <Plus size={13} />
            </Link>
          </div>

          {/* Purchase (+) */}
          <div className="inline-flex items-center bg-rose-600 hover:bg-rose-700 text-white rounded font-medium text-xs shadow-xs transition-colors overflow-hidden">
            <Link
              href="/company/purchases"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 hover:bg-black/10 transition-colors"
            >
              <ShoppingCart size={14} />
              <span>Purchase</span>
            </Link>
            <div className="border-l border-white/30 h-4 my-auto" />
            <Link
              href="/company/purchases"
              title="Create Purchase"
              className="px-2 py-1.5 hover:bg-black/10 transition-colors flex items-center justify-center"
            >
              <Plus size={13} />
            </Link>
          </div>

          {/* Estimate / Quote (+) */}
          <div className="inline-flex items-center bg-cyan-700 hover:bg-cyan-800 text-white rounded font-medium text-xs shadow-xs transition-colors overflow-hidden">
            <Link
              href="/company/income-estimate-quote"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 hover:bg-black/10 transition-colors"
            >
              <FileText size={14} />
              <span>Estimate</span>
            </Link>
            <div className="border-l border-white/30 h-4 my-auto" />
            <Link
              href="/company/income-estimate-quote/create"
              title="Create Estimate / Quote"
              className="px-2 py-1.5 hover:bg-black/10 transition-colors flex items-center justify-center"
            >
              <Plus size={13} />
            </Link>
          </div>

          {/* Delivery Challan (+) */}
          <div className="inline-flex items-center bg-teal-600 hover:bg-teal-700 text-white rounded font-medium text-xs shadow-xs transition-colors overflow-hidden">
            <Link
              href="/company/delivery-challans"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 hover:bg-black/10 transition-colors"
            >
              <Truck size={14} />
              <span>Delivery Challan</span>
            </Link>
            <div className="border-l border-white/30 h-4 my-auto" />
            <Link
              href="/company/delivery-challans/create"
              title="Create Delivery Challan"
              aria-label="Create Delivery Challan"
              className="px-2 py-1.5 hover:bg-black/10 transition-colors flex items-center justify-center"
            >
              <Plus size={13} />
            </Link>
          </div>
        </div>
      </div>

      {/* Top 3 Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Sales & Purchase */}
        <div className="bg-white p-4 rounded-md border border-zinc-200 shadow-xs">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-2 mb-3">
            <span className="text-[11px] font-bold text-zinc-600 tracking-wider uppercase">
              Sales and Purchase
            </span>
            <div className="flex items-center gap-1 text-[11px] text-zinc-500 border border-zinc-200 rounded px-2 py-0.5 bg-zinc-50">
              <span>Today</span>
              <ChevronDown size={11} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-50 text-emerald-600 rounded">
                <ArrowUpRight size={16} />
              </div>
              <div>
                <span className="text-[10px] text-zinc-400 block font-medium">Sales</span>
                <span className="text-sm font-bold text-zinc-800 font-mono">
                  ₹{metrics.sales.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-50 text-blue-600 rounded">
                <ArrowDownRight size={16} />
              </div>
              <div>
                <span className="text-[10px] text-zinc-400 block font-medium">Purchase</span>
                <span className="text-sm font-bold text-zinc-800 font-mono">
                  ₹{metrics.purchases.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: Receivables & Payables */}
        <div className="bg-white p-4 rounded-md border border-zinc-200 shadow-xs">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-2 mb-3">
            <span className="text-[11px] font-bold text-zinc-600 tracking-wider uppercase">
              Receivables and Payables
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-teal-50 text-teal-600 rounded">
                <TrendingUp size={16} />
              </div>
              <div>
                <span className="text-[10px] text-zinc-400 block font-medium">Receivables</span>
                <span className="text-sm font-bold text-teal-700 font-mono">
                  ₹{metrics.receivables.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="p-2 bg-rose-50 text-rose-600 rounded">
                <TrendingDown size={16} />
              </div>
              <div>
                <span className="text-[10px] text-zinc-400 block font-medium">Payables</span>
                <span className="text-sm font-bold text-zinc-800 font-mono">
                  ₹{metrics.payables.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Cash & Bank */}
        <div className="bg-white p-4 rounded-md border border-zinc-200 shadow-xs">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-2 mb-3">
            <span className="text-[11px] font-bold text-zinc-600 tracking-wider uppercase">
              Cash and Bank
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-purple-50 text-[#420f48] rounded">
                <CreditCard size={16} />
              </div>
              <div>
                <span className="text-[10px] text-zinc-400 block font-medium">Cash</span>
                <span className="text-sm font-bold text-zinc-800 font-mono">
                  ₹{metrics.cashBank.toFixed(2)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="p-2 bg-indigo-50 text-indigo-600 rounded">
                <Building size={16} />
              </div>
              <div>
                <span className="text-[10px] text-zinc-400 block font-medium">Bank</span>
                <span className="text-sm font-bold text-zinc-800 font-mono">₹0.00</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Section: P&L Table + Quick Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* P&L Table */}
        <div className="lg:col-span-3 bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
          <div className="p-3 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between">
            <h3 className="text-xs font-bold text-[#420f48] tracking-wide uppercase">
              P&L (Profit & Loss)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#420f48] text-white font-semibold">
                  <th className="py-2.5 px-3 border-r border-[#521559]">Particulars</th>
                  <th className="py-2.5 px-3 border-r border-[#521559]">This Month</th>
                  <th className="py-2.5 px-3 border-r border-[#521559]">Last Month</th>
                  <th className="py-2.5 px-3 border-r border-[#521559]">This Quarter</th>
                  <th className="py-2.5 px-3 border-r border-[#521559]">Last Quarter</th>
                  <th className="py-2.5 px-3">This Year</th>
                </tr>
              </thead>
              <tbody>
                {plData.map((row, idx) => (
                  <tr
                    key={row.name}
                    className={`border-b border-zinc-200 ${
                      row.isBold
                        ? 'bg-purple-50 font-bold text-[#420f48]'
                        : idx % 2 === 0
                        ? 'bg-white'
                        : 'bg-[#fafafa]'
                    }`}
                  >
                    <td className="py-2 px-3 border-r border-zinc-100">{row.name}</td>
                    <td className="py-2 px-3 border-r border-zinc-100 font-mono">{row.thisMonth}</td>
                    <td className="py-2 px-3 border-r border-zinc-100 font-mono">{row.lastMonth}</td>
                    <td className="py-2 px-3 border-r border-zinc-100 font-mono">{row.thisQtr}</td>
                    <td className="py-2 px-3 border-r border-zinc-100 font-mono">{row.lastQtr}</td>
                    <td className="py-2 px-3 font-mono">{row.thisYear}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Quick Reports Card */}
        <div className="bg-white rounded-md border border-zinc-200 shadow-xs p-4 flex flex-col justify-between">
          <div>
            <h3 className="text-xs font-bold text-zinc-700 tracking-wide uppercase border-b pb-2 mb-3">
              Quick Reports
            </h3>
            <div className="space-y-2">
              <Link
                href="/company/reports/financial-reports"
                className="block p-2 bg-[#420f48] hover:bg-[#52135a] text-white text-xs font-semibold rounded text-center"
              >
                Financial Reports Hub
              </Link>
              <Link
                href="/company/sales"
                className="block p-2 bg-[#420f48] hover:bg-[#52135a] text-white text-xs font-semibold rounded text-center"
              >
                Sales Invoices
              </Link>
              <Link
                href="/company/ledgers"
                className="block p-2 bg-[#420f48] hover:bg-[#52135a] text-white text-xs font-semibold rounded text-center"
              >
                Ledger Accounts
              </Link>
              <Link
                href="/company/item-master"
                className="block p-2 bg-[#420f48] hover:bg-[#52135a] text-white text-xs font-semibold rounded text-center"
              >
                Item Master Stock
              </Link>
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-100 mt-4 text-center">
            <Link
              href="/company/backup"
              className="text-[11px] text-emerald-700 font-semibold hover:underline block"
            >
              • Manage Database Backups
            </Link>
          </div>
        </div>
      </div>

      {/* Tables: Top Selling vs Least Selling Items */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Top Selling Items */}
        <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
          <div className="p-3 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-800">Top Selling Items</span>
            <span className="text-[11px] text-zinc-500">All sales invoices</span>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#420f48] text-white">
                <th className="py-2 px-3 w-12">Sr No.</th>
                <th className="py-2 px-3">Item Name</th>
                <th className="py-2 px-3 text-right">Qty Sold</th>
              </tr>
            </thead>
            <tbody>
              {metrics.topSelling.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-4 text-center text-zinc-400">
                    No item sales recorded.
                  </td>
                </tr>
              ) : (
                metrics.topSelling.map((item) => (
                  <tr key={item.sr} className="border-b border-zinc-100 hover:bg-zinc-50">
                    <td className="py-1.5 px-3 text-zinc-500">{item.sr}</td>
                    <td className="py-1.5 px-3 font-medium text-zinc-800">{item.name}</td>
                    <td className="py-1.5 px-3 text-right font-bold text-[#420f48]">
                      {item.qty}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Least Selling Items */}
        <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
          <div className="p-3 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-800">Least Selling Items</span>
            <span className="text-[11px] text-zinc-500">Items with sales</span>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#420f48] text-white">
                <th className="py-2 px-3 w-12">Sr No.</th>
                <th className="py-2 px-3">Item Name</th>
                <th className="py-2 px-3 text-right">Qty Sold</th>
              </tr>
            </thead>
            <tbody>
              {metrics.leastSelling.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-4 text-center text-zinc-400">
                    No item sales recorded.
                  </td>
                </tr>
              ) : (
                metrics.leastSelling.map((item) => (
                  <tr key={item.sr} className="border-b border-zinc-100 hover:bg-zinc-50">
                    <td className="py-1.5 px-3 text-zinc-500">{item.sr}</td>
                    <td className="py-1.5 px-3 font-medium text-zinc-800">{item.name}</td>
                    <td className="py-1.5 px-3 text-right text-zinc-500">{item.qty}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
