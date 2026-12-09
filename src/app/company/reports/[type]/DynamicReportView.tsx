'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Search,
  Filter,
  CheckCircle,
  AlertCircle,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Boxes,
  Users,
  Building2,
  Calendar,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import ReportHeader from '@/components/ReportHeader';
import ReportCharts from '@/components/ReportCharts';

export default function DynamicReportView({ reportType }: { reportType: string }) {
  const [startDate, setStartDate] = useState('01-04-2026');
  const [endDate, setEndDate] = useState('31-03-2027');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [reportData, setReportData] = useState<any>(null);
  const [selectedLedgerId, setSelectedLedgerId] = useState<string>('');

  const fetchReport = async () => {
    setLoading(true);
    try {
      const url = new URL('/api/reports', window.location.origin);
      url.searchParams.set('type', reportType);
      if (startDate) url.searchParams.set('startDate', startDate);
      if (endDate) url.searchParams.set('endDate', endDate);
      if (selectedLedgerId) url.searchParams.set('ledgerId', selectedLedgerId);

      const res = await fetch(url.toString());
      if (res.ok) {
        const data = await res.json();
        setReportData(data);
        if (data.ledgers && data.ledgers.length > 0 && !selectedLedgerId) {
          setSelectedLedgerId(data.currentLedger?.id || data.ledgers[0].id);
        }
      }
    } catch (err) {
      console.error('Failed to load report data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [reportType, selectedLedgerId]);

  const formatCurrency = (val: any) => {
    const num = Number(val) || 0;
    return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  // Export to Excel
  const handleExportExcel = () => {
    if (!reportData) return;

    let dataToExport: any[] = [];
    if (reportData.rows) {
      dataToExport = reportData.rows;
    } else if (reportData.entries) {
      dataToExport = reportData.entries;
    } else if (reportData.vouchers) {
      dataToExport = reportData.vouchers;
    } else if (reportData.liabilities && reportData.assets) {
      dataToExport = [
        ...reportData.liabilities.map((l: any) => ({
          Type: 'Liability',
          Group: l.groupName,
          Amount: l.total,
        })),
        ...reportData.assets.map((a: any) => ({
          Type: 'Asset',
          Group: a.groupName,
          Amount: a.total,
        })),
      ];
    }

    if (dataToExport.length === 0) {
      alert('No data available to export.');
      return;
    }

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `${reportType}-report-${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  // Filtered rows for generic/table views
  const filteredRows = useMemo(() => {
    if (!reportData?.rows) return [];
    if (!searchQuery.trim()) return reportData.rows;
    const q = searchQuery.toLowerCase();
    return reportData.rows.filter((r: any) =>
      Object.values(r).some((val) => String(val).toLowerCase().includes(q))
    );
  }, [reportData?.rows, searchQuery]);

  // Filtered vouchers for ledger report
  const filteredVouchers = useMemo(() => {
    if (!reportData?.vouchers) return [];
    if (!searchQuery.trim()) return reportData.vouchers;
    const q = searchQuery.toLowerCase();
    return reportData.vouchers.filter((v: any) =>
      Object.values(v).some((val) => String(val).toLowerCase().includes(q))
    );
  }, [reportData?.vouchers, searchQuery]);

  // Filtered entries for day-book
  const filteredDayBook = useMemo(() => {
    if (!reportData?.entries) return [];
    if (!searchQuery.trim()) return reportData.entries;
    const q = searchQuery.toLowerCase();
    return reportData.entries.filter((e: any) =>
      Object.values(e).some((val) => String(val).toLowerCase().includes(q))
    );
  }, [reportData?.entries, searchQuery]);

  const reportTitle =
    reportData?.reportName ||
    reportType
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <div className="p-4 space-y-4">
      {/* Reusable Header with Search & Excel Export */}
      <ReportHeader
        title={reportTitle}
        startDate={startDate}
        endDate={endDate}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onRefresh={fetchReport}
        onExportExcel={handleExportExcel}
      />

      {loading ? (
        <div className="bg-white p-12 rounded-md border border-zinc-200 text-center shadow-xs">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-3 border-[#420f48] border-t-transparent mb-3" />
          <p className="text-xs text-zinc-600 font-medium">Generating financial statement from books...</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 1. TRIAL BALANCE VIEW */}
          {reportType === 'trial-balance' && reportData && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-zinc-500 font-medium">Total Closing Debit</span>
                    <h3 className="text-sm font-bold text-zinc-800">
                      {formatCurrency(reportData.summary?.totalClosingDr)}
                    </h3>
                  </div>
                  <div className="p-2 bg-blue-50 text-blue-600 rounded">
                    <TrendingUp size={16} />
                  </div>
                </div>

                <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-zinc-500 font-medium">Total Closing Credit</span>
                    <h3 className="text-sm font-bold text-zinc-800">
                      {formatCurrency(reportData.summary?.totalClosingCr)}
                    </h3>
                  </div>
                  <div className="p-2 bg-purple-50 text-[#420f48] rounded">
                    <TrendingDown size={16} />
                  </div>
                </div>

                <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-zinc-500 font-medium">Balance Status</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {reportData.summary?.isBalanced ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                          <CheckCircle size={14} /> Balanced (₹0.00 Diff)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-600">
                          <AlertCircle size={14} /> Diff: {formatCurrency(reportData.summary?.difference)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-purple-50/60 border-b border-purple-100 text-zinc-700 font-semibold">
                        <th className="p-2.5 w-12 text-center">Sr.</th>
                        <th className="p-2.5">Ledger Name</th>
                        <th className="p-2.5">Group</th>
                        <th className="p-2.5 text-right">Opening Dr</th>
                        <th className="p-2.5 text-right">Opening Cr</th>
                        <th className="p-2.5 text-right">Trans Dr</th>
                        <th className="p-2.5 text-right">Trans Cr</th>
                        <th className="p-2.5 text-right font-bold text-[#420f48]">Closing Dr</th>
                        <th className="p-2.5 text-right font-bold text-[#420f48]">Closing Cr</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 text-zinc-600">
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="p-8 text-center text-zinc-400">
                            No ledger records found.
                          </td>
                        </tr>
                      ) : (
                        filteredRows.map((r: any, idx: number) => (
                          <tr key={r.id || idx} className="hover:bg-zinc-50/80 transition-colors">
                            <td className="p-2.5 text-center text-zinc-400">{idx + 1}</td>
                            <td className="p-2.5 font-medium text-zinc-800">{r.name}</td>
                            <td className="p-2.5">
                              <span className="px-1.5 py-0.5 bg-zinc-100 text-zinc-600 rounded text-[10px]">
                                {r.groupName}
                              </span>
                            </td>
                            <td className="p-2.5 text-right font-mono">{formatCurrency(r.openingDr)}</td>
                            <td className="p-2.5 text-right font-mono">{formatCurrency(r.openingCr)}</td>
                            <td className="p-2.5 text-right font-mono">{formatCurrency(r.transactionDr)}</td>
                            <td className="p-2.5 text-right font-mono">{formatCurrency(r.transactionCr)}</td>
                            <td className="p-2.5 text-right font-mono font-semibold text-zinc-900 bg-purple-50/20">
                              {formatCurrency(r.closingDr)}
                            </td>
                            <td className="p-2.5 text-right font-mono font-semibold text-zinc-900 bg-purple-50/20">
                              {formatCurrency(r.closingCr)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot className="bg-purple-100/60 font-bold text-zinc-900 border-t-2 border-purple-300">
                      <tr>
                        <td colSpan={7} className="p-2.5 text-right uppercase tracking-wider text-[11px]">
                          Grand Total:
                        </td>
                        <td className="p-2.5 text-right font-mono text-[#420f48] text-xs">
                          {formatCurrency(reportData.summary?.totalClosingDr)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-[#420f48] text-xs">
                          {formatCurrency(reportData.summary?.totalClosingCr)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 2. TRADING AND PROFIT & LOSS VIEW */}
          {reportType === 'trading-pl' && reportData && (
            <div className="space-y-4">
              {reportData.chartData && (
                <ReportCharts
                  title="Revenue, Cost & Profit Breakdown"
                  type="bar"
                  data={reportData.chartData}
                  dataKeys={[{ key: 'value', name: 'Amount (₹)', color: '#420f48' }]}
                />
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-purple-50/70 border-b border-purple-100 flex items-center justify-between">
                    <h3 className="font-bold text-xs text-zinc-800 uppercase tracking-wide">
                      Trading Account
                    </h3>
                    <span className="text-[10px] text-zinc-500 font-medium">Direct Cost & Sales</span>
                  </div>
                  <div className="p-4 space-y-2.5 text-xs">
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-zinc-600">To Opening Stock:</span>
                      <span className="font-mono font-medium">{formatCurrency(reportData.trading?.openingStock)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-zinc-600">To Purchases:</span>
                      <span className="font-mono font-medium">{formatCurrency(reportData.trading?.purchases)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-zinc-600">To Direct Expenses:</span>
                      <span className="font-mono font-medium">{formatCurrency(reportData.trading?.directExpenses)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-zinc-600">By Sales Revenue:</span>
                      <span className="font-mono font-medium">{formatCurrency(reportData.trading?.sales)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-zinc-600">By Closing Stock:</span>
                      <span className="font-mono font-medium">{formatCurrency(reportData.trading?.closingStock)}</span>
                    </div>
                    <div className="flex justify-between py-2 pt-3 border-t-2 border-purple-200 bg-purple-50/40 px-2 rounded font-bold">
                      <span className="text-[#420f48]">Gross Profit c/d:</span>
                      <span className="font-mono text-emerald-700 text-sm">
                        {formatCurrency(reportData.trading?.grossProfit)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-purple-50/70 border-b border-purple-100 flex items-center justify-between">
                    <h3 className="font-bold text-xs text-zinc-800 uppercase tracking-wide">
                      Profit & Loss Account
                    </h3>
                    <span className="text-[10px] text-zinc-500 font-medium">Operating Overhead & Net Margin</span>
                  </div>
                  <div className="p-4 space-y-2.5 text-xs">
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-zinc-600">By Gross Profit b/d:</span>
                      <span className="font-mono font-medium">{formatCurrency(reportData.profitAndLoss?.grossProfit)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-zinc-600">By Indirect Incomes:</span>
                      <span className="font-mono font-medium">{formatCurrency(reportData.profitAndLoss?.indirectIncomes)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-zinc-600">To Indirect Expenses:</span>
                      <span className="font-mono font-medium">{formatCurrency(reportData.profitAndLoss?.indirectExpenses)}</span>
                    </div>
                    <div className="flex justify-between py-2 pt-3 border-t-2 border-purple-200 bg-purple-50/40 px-2 rounded font-bold">
                      <span className="text-[#420f48]">Net Profit Transferred to Capital:</span>
                      <span className="font-mono text-emerald-700 text-sm">
                        {formatCurrency(reportData.profitAndLoss?.netProfit)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. BALANCE SHEET VIEW */}
          {(reportType === 'balance-sheet' || reportType === 'balance-sheet-vertical') && reportData && (
            <div className="space-y-4">
              <div className="bg-white p-3.5 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-zinc-700">Financial Position</h3>
                  <p className="text-[11px] text-zinc-500">As on {endDate}</p>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <span className="text-zinc-500">Total Liabilities: </span>
                    <span className="font-bold font-mono text-zinc-900">
                      {formatCurrency(reportData.summary?.totalLiabilities)}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Total Assets: </span>
                    <span className="font-bold font-mono text-zinc-900">
                      {formatCurrency(reportData.summary?.totalAssets)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                    <CheckCircle size={14} /> Tally Balanced
                  </div>
                </div>
              </div>

              {reportData.chartData && (
                <ReportCharts
                  title="Balance Sheet Assets & Liabilities Distribution"
                  type="bar"
                  data={reportData.chartData}
                  dataKeys={[{ key: 'amount', name: 'Amount (₹)', color: '#420f48' }]}
                  xKey="category"
                />
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-purple-50/70 border-b border-purple-100 flex items-center justify-between">
                    <h3 className="font-bold text-xs text-zinc-800 uppercase tracking-wider">
                      Liabilities
                    </h3>
                    <span className="font-bold font-mono text-xs text-[#420f48]">
                      {formatCurrency(reportData.summary?.totalLiabilities)}
                    </span>
                  </div>
                  <div className="p-3 divide-y divide-zinc-100 text-xs">
                    {reportData.liabilities?.map((grp: any, idx: number) => (
                      <div key={idx} className="py-2.5 space-y-1">
                        <div className="flex justify-between font-semibold text-zinc-800">
                          <span>{grp.groupName}</span>
                          <span className="font-mono">{formatCurrency(grp.total)}</span>
                        </div>
                        {grp.items?.map((it: any, iIdx: number) => (
                          <div key={iIdx} className="flex justify-between pl-3 text-zinc-500 text-[11px]">
                            <span>{it.name}</span>
                            <span className="font-mono">{formatCurrency(it.amount)}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-purple-50/70 border-b border-purple-100 flex items-center justify-between">
                    <h3 className="font-bold text-xs text-zinc-800 uppercase tracking-wider">
                      Assets
                    </h3>
                    <span className="font-bold font-mono text-xs text-[#420f48]">
                      {formatCurrency(reportData.summary?.totalAssets)}
                    </span>
                  </div>
                  <div className="p-3 divide-y divide-zinc-100 text-xs">
                    {reportData.assets?.map((grp: any, idx: number) => (
                      <div key={idx} className="py-2.5 space-y-1">
                        <div className="flex justify-between font-semibold text-zinc-800">
                          <span>{grp.groupName}</span>
                          <span className="font-mono">{formatCurrency(grp.total)}</span>
                        </div>
                        {grp.items?.map((it: any, iIdx: number) => (
                          <div key={iIdx} className="flex justify-between pl-3 text-zinc-500 text-[11px]">
                            <span>{it.name}</span>
                            <span className="font-mono">{formatCurrency(it.amount)}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. CASH FLOW STATEMENT VIEW */}
          {reportType === 'cash-flow' && reportData && (
            <div className="space-y-4">
              {reportData.chartData && (
                <ReportCharts
                  title="Cash Flow Summary"
                  type="bar"
                  data={reportData.chartData}
                  dataKeys={[{ key: 'amount', name: 'Cash (₹)', color: '#0d9488' }]}
                />
              )}

              <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden p-4 space-y-3 text-xs">
                <div className="flex justify-between py-2 border-b border-zinc-100 font-bold text-zinc-800">
                  <span>Opening Cash & Bank Balance:</span>
                  <span className="font-mono">{formatCurrency(reportData.summary?.openingCashBank)}</span>
                </div>
                <div className="flex justify-between py-1.5 pl-3 text-zinc-600">
                  <span>Cash Inflows from Operating Activities (Sales Collections):</span>
                  <span className="font-mono font-medium text-emerald-600">
                    +{formatCurrency(reportData.operating?.cashReceiptsFromCustomers)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 pl-3 text-zinc-600">
                  <span>Cash Outflows to Suppliers / Expenses:</span>
                  <span className="font-mono font-medium text-rose-600">
                    -{formatCurrency(reportData.operating?.cashPaidToSuppliers)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-t border-b border-zinc-200 font-bold bg-zinc-50 px-2 rounded">
                  <span>Net Cash Increase / Decrease:</span>
                  <span className="font-mono text-zinc-900">{formatCurrency(reportData.summary?.netChange)}</span>
                </div>
                <div className="flex justify-between py-2.5 font-bold text-sm bg-purple-50/50 px-3 rounded text-[#420f48]">
                  <span>Closing Cash & Bank Balance:</span>
                  <span className="font-mono">{formatCurrency(reportData.summary?.closingCashBank)}</span>
                </div>
              </div>
            </div>
          )}

          {/* 5. LEDGER STATEMENT REPORT VIEW */}
          {reportType === 'ledger' && reportData && (
            <div className="space-y-4">
              <div className="bg-white p-3.5 rounded-md border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-zinc-700">Select Ledger Account:</span>
                  <select
                    value={selectedLedgerId}
                    onChange={(e) => setSelectedLedgerId(e.target.value)}
                    className="border border-zinc-200 rounded px-2.5 py-1 text-xs bg-white font-medium focus:outline-none focus:border-[#420f48]"
                  >
                    {reportData.ledgers?.map((l: any) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.group})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-zinc-600">
                    <span>Opening Balance: </span>
                    <span className="font-bold font-mono text-zinc-800">
                      {formatCurrency(reportData.openingBalance)} {reportData.openingBalanceType}
                    </span>
                  </div>
                  <div className="text-zinc-600">
                    <span>Closing Balance: </span>
                    <span className="font-bold font-mono text-[#420f48]">
                      {formatCurrency(reportData.summary?.closingBalance)} {reportData.summary?.closingBalanceType}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-purple-50/60 border-b border-purple-100 text-zinc-700 font-semibold">
                        <th className="p-2.5">Date</th>
                        <th className="p-2.5">Particulars</th>
                        <th className="p-2.5">Voucher Type</th>
                        <th className="p-2.5">Voucher No</th>
                        <th className="p-2.5 text-right">Debit (₹)</th>
                        <th className="p-2.5 text-right">Credit (₹)</th>
                        <th className="p-2.5 text-right font-bold text-[#420f48]">Balance (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 text-zinc-600">
                      {filteredVouchers.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-zinc-400">
                            No transactions recorded for this ledger in the selected period.
                          </td>
                        </tr>
                      ) : (
                        filteredVouchers.map((v: any, idx: number) => (
                          <tr key={v.id || idx} className="hover:bg-zinc-50/80 transition-colors">
                            <td className="p-2.5 font-medium">{v.date}</td>
                            <td className="p-2.5">{v.particulars}</td>
                            <td className="p-2.5">
                              <span className="px-1.5 py-0.5 bg-purple-50 text-[#420f48] rounded text-[10px] font-medium">
                                {v.voucherType}
                              </span>
                            </td>
                            <td className="p-2.5 font-mono text-zinc-800">{v.voucherNo}</td>
                            <td className="p-2.5 text-right font-mono text-zinc-900 font-medium">
                              {v.debit > 0 ? formatCurrency(v.debit) : '-'}
                            </td>
                            <td className="p-2.5 text-right font-mono text-zinc-900 font-medium">
                              {v.credit > 0 ? formatCurrency(v.credit) : '-'}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-zinc-900 bg-purple-50/20">
                              {formatCurrency(v.runningBalance)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot className="bg-purple-100/60 font-bold text-zinc-900 border-t-2 border-purple-300">
                      <tr>
                        <td colSpan={4} className="p-2.5 text-right uppercase tracking-wider text-[11px]">
                          Period Totals:
                        </td>
                        <td className="p-2.5 text-right font-mono text-zinc-900">
                          {formatCurrency(reportData.summary?.totalDebit)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-zinc-900">
                          {formatCurrency(reportData.summary?.totalCredit)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-[#420f48]">
                          {formatCurrency(reportData.summary?.closingBalance)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 6. DAY BOOK VIEW */}
          {reportType === 'day-book' && reportData && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-zinc-500 font-medium">Total Entries</span>
                    <h3 className="text-sm font-bold text-zinc-800">{reportData.summary?.totalEntries || 0}</h3>
                  </div>
                  <div className="p-2 bg-purple-50 text-[#420f48] rounded">
                    <Calendar size={16} />
                  </div>
                </div>

                <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-zinc-500 font-medium">Total Debit</span>
                    <h3 className="text-sm font-bold text-zinc-800">
                      {formatCurrency(reportData.summary?.totalDebit)}
                    </h3>
                  </div>
                  <div className="p-2 bg-blue-50 text-blue-600 rounded">
                    <TrendingUp size={16} />
                  </div>
                </div>

                <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-zinc-500 font-medium">Total Credit</span>
                    <h3 className="text-sm font-bold text-zinc-800">
                      {formatCurrency(reportData.summary?.totalCredit)}
                    </h3>
                  </div>
                  <div className="p-2 bg-emerald-50 text-emerald-600 rounded">
                    <TrendingDown size={16} />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-purple-50/60 border-b border-purple-100 text-zinc-700 font-semibold">
                        <th className="p-2.5">Date</th>
                        <th className="p-2.5">Party Name</th>
                        <th className="p-2.5">Voucher Type</th>
                        <th className="p-2.5">Voucher No</th>
                        <th className="p-2.5 text-right">Taxable Value</th>
                        <th className="p-2.5 text-right">Tax (GST)</th>
                        <th className="p-2.5 text-right">Debit (₹)</th>
                        <th className="p-2.5 text-right">Credit (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 text-zinc-600">
                      {filteredDayBook.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-zinc-400">
                            No vouchers found for selected date range.
                          </td>
                        </tr>
                      ) : (
                        filteredDayBook.map((e: any, idx: number) => (
                          <tr key={e.id || idx} className="hover:bg-zinc-50/80 transition-colors">
                            <td className="p-2.5 font-medium">{e.date}</td>
                            <td className="p-2.5 font-medium text-zinc-800">{e.party}</td>
                            <td className="p-2.5">
                              <span className="px-1.5 py-0.5 bg-zinc-100 text-zinc-700 rounded text-[10px]">
                                {e.voucherType}
                              </span>
                            </td>
                            <td className="p-2.5 font-mono">{e.voucherNo}</td>
                            <td className="p-2.5 text-right font-mono">{formatCurrency(e.taxableValue)}</td>
                            <td className="p-2.5 text-right font-mono">{formatCurrency(e.tax)}</td>
                            <td className="p-2.5 text-right font-mono font-medium text-zinc-900">
                              {e.debit > 0 ? formatCurrency(e.debit) : '-'}
                            </td>
                            <td className="p-2.5 text-right font-mono font-medium text-zinc-900">
                              {e.credit > 0 ? formatCurrency(e.credit) : '-'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot className="bg-purple-100/60 font-bold text-zinc-900 border-t-2 border-purple-300">
                      <tr>
                        <td colSpan={6} className="p-2.5 text-right uppercase tracking-wider text-[11px]">
                          Total:
                        </td>
                        <td className="p-2.5 text-right font-mono text-[#420f48]">
                          {formatCurrency(reportData.summary?.totalDebit)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-[#420f48]">
                          {formatCurrency(reportData.summary?.totalCredit)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 7. SALES / PURCHASE / INVENTORY / PROFIT / AGING REPORT VIEWS */}
          {![
            'trial-balance',
            'trading-pl',
            'balance-sheet',
            'balance-sheet-vertical',
            'cash-flow',
            'ledger',
            'day-book',
          ].includes(reportType) &&
            reportData && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                    <div>
                      <span className="text-[11px] text-zinc-500 font-medium">Total Records</span>
                      <h3 className="text-sm font-bold text-zinc-800">
                        {reportData.summary?.totalParties ??
                          reportData.summary?.totalInvoices ??
                          reportData.summary?.totalItems ??
                          reportData.summary?.totalBills ??
                          reportData.summary?.totalAccounts ??
                          reportData.summary?.totalRecords ??
                          filteredRows.length}
                      </h3>
                    </div>
                    <div className="p-2 bg-purple-50 text-[#420f48] rounded">
                      <Users size={16} />
                    </div>
                  </div>

                  {reportData.summary?.totalTaxable !== undefined && (
                    <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                      <div>
                        <span className="text-[11px] text-zinc-500 font-medium">Total Taxable</span>
                        <h3 className="text-sm font-bold text-zinc-800">
                          {formatCurrency(reportData.summary.totalTaxable)}
                        </h3>
                      </div>
                      <div className="p-2 bg-blue-50 text-blue-600 rounded">
                        <TrendingUp size={16} />
                      </div>
                    </div>
                  )}

                  {(reportData.summary?.totalAmount !== undefined ||
                    reportData.summary?.totalStockValue !== undefined ||
                    reportData.summary?.totalProfit !== undefined ||
                    reportData.summary?.totalDue !== undefined) && (
                    <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                      <div>
                        <span className="text-[11px] text-zinc-500 font-medium">
                          {reportType.includes('stock')
                            ? 'Total Stock Valuation'
                            : reportType.includes('profit')
                            ? 'Total Gross Profit'
                            : reportType.includes('ageing') || reportType.includes('outstanding')
                            ? 'Total Outstanding Due'
                            : 'Grand Total Amount'}
                        </span>
                        <h3 className="text-sm font-bold text-[#420f48]">
                          {formatCurrency(
                            reportData.summary?.totalStockValue ??
                              reportData.summary?.totalProfit ??
                              reportData.summary?.totalDue ??
                              reportData.summary?.totalAmount
                          )}
                        </h3>
                      </div>
                      <div className="p-2 bg-emerald-50 text-emerald-600 rounded">
                        <DollarSign size={16} />
                      </div>
                    </div>
                  )}

                  {reportData.summary?.overallMargin && (
                    <div className="bg-white p-3 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
                      <div>
                        <span className="text-[11px] text-zinc-500 font-medium">Average Margin</span>
                        <h3 className="text-sm font-bold text-emerald-600">
                          {reportData.summary.overallMargin}
                        </h3>
                      </div>
                      <div className="p-2 bg-emerald-50 text-emerald-600 rounded">
                        <TrendingUp size={16} />
                      </div>
                    </div>
                  )}
                </div>

                {reportData.chartData && reportData.chartData.length > 0 && (
                  <ReportCharts
                    title={
                      reportType.includes('monthly')
                        ? 'Monthly Trend Analysis'
                        : reportType.includes('stock')
                        ? 'Inventory Valuation Distribution'
                        : reportType.includes('ageing')
                        ? 'Aging Buckets Analysis'
                        : 'Comparative Report Chart'
                    }
                    type={
                      reportType.includes('monthly')
                        ? 'area'
                        : reportType.includes('stock')
                        ? 'pie'
                        : 'bar'
                    }
                    data={reportData.chartData}
                    xKey={reportType.includes('ageing') ? 'bucket' : reportType.includes('monthly') ? 'month' : 'name'}
                    dataKeys={
                      reportType.includes('monthly')
                        ? [{ key: 'Sales', name: 'Sales Revenue', color: '#420f48' }]
                        : reportType.includes('profit')
                        ? [
                            { key: 'Sales', name: 'Sale Amount', color: '#420f48' },
                            { key: 'Profit', name: 'Gross Profit', color: '#0d9488' },
                          ]
                        : [{ key: 'amount', name: 'Amount (₹)', color: '#420f48' }]
                    }
                  />
                )}

                <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-purple-50/60 border-b border-purple-100 text-zinc-700 font-semibold">
                          <th className="p-2.5 w-12 text-center">Sr.</th>
                          {reportType === 'sales-party' && (
                            <>
                              <th className="p-2.5">Party Name</th>
                              <th className="p-2.5 text-center">Invoices</th>
                              <th className="p-2.5 text-right">Taxable Value</th>
                              <th className="p-2.5 text-right">CGST</th>
                              <th className="p-2.5 text-right">SGST</th>
                              <th className="p-2.5 text-right">IGST</th>
                              <th className="p-2.5 text-right font-bold text-[#420f48]">Total Amount</th>
                              <th className="p-2.5 text-right text-rose-600 font-semibold">Due Amount</th>
                            </>
                          )}

                          {reportType === 'sales-invoice' && (
                            <>
                              <th className="p-2.5">Invoice No</th>
                              <th className="p-2.5">Date</th>
                              <th className="p-2.5">Party Name</th>
                              <th className="p-2.5 text-right">Taxable Value</th>
                              <th className="p-2.5 text-right">CGST</th>
                              <th className="p-2.5 text-right">SGST</th>
                              <th className="p-2.5 text-right font-bold text-[#420f48]">Invoice Amount</th>
                              <th className="p-2.5 text-right">Due Amount</th>
                              <th className="p-2.5 text-center">Status</th>
                            </>
                          )}

                          {(reportType === 'stock-summary' || reportType === 'low-stock') && (
                            <>
                              <th className="p-2.5">Item Name</th>
                              <th className="p-2.5">Group</th>
                              <th className="p-2.5 text-center">UOM</th>
                              <th className="p-2.5 text-center">HSN Code</th>
                              <th className="p-2.5 text-right">Closing Qty</th>
                              <th className="p-2.5 text-right">Valuation Rate</th>
                              <th className="p-2.5 text-right font-bold text-[#420f48]">Stock Value</th>
                              <th className="p-2.5 text-center">Status</th>
                            </>
                          )}

                          {(reportType === 'bill-profit' || reportType === 'item-profit') && (
                            <>
                              <th className="p-2.5">Invoice / Ref No</th>
                              <th className="p-2.5">Date</th>
                              <th className="p-2.5">Party</th>
                              <th className="p-2.5 text-right">Sale Amount</th>
                              <th className="p-2.5 text-right">Est. Cost</th>
                              <th className="p-2.5 text-right font-bold text-emerald-600">Gross Profit</th>
                              <th className="p-2.5 text-center">Margin %</th>
                            </>
                          )}

                          {(reportType.includes('ageing') || reportType.includes('outstanding')) && (
                            <>
                              <th className="p-2.5">Party Name</th>
                              <th className="p-2.5">GSTIN</th>
                              <th className="p-2.5 text-right font-bold text-[#420f48]">Total Due</th>
                              <th className="p-2.5 text-right">0 - 30 Days</th>
                              <th className="p-2.5 text-right">31 - 60 Days</th>
                              <th className="p-2.5 text-right">61 - 90 Days</th>
                              <th className="p-2.5 text-right text-rose-600 font-semibold">90+ Days</th>
                            </>
                          )}

                          {reportType === 'sales-monthly' && (
                            <>
                              <th className="p-2.5">Month</th>
                              <th className="p-2.5 text-center">Invoice Count</th>
                              <th className="p-2.5 text-right">Taxable Value</th>
                              <th className="p-2.5 text-right">Tax (GST)</th>
                              <th className="p-2.5 text-right font-bold text-[#420f48]">Total Sales</th>
                            </>
                          )}

                          {reportType.includes('master') && (
                            <>
                              <th className="p-2.5">Name</th>
                              <th className="p-2.5">Group</th>
                              <th className="p-2.5">GSTIN</th>
                              <th className="p-2.5">PAN</th>
                              <th className="p-2.5 text-right">Closing Balance</th>
                              <th className="p-2.5 text-center">Status</th>
                            </>
                          )}

                          {reportType === 'cash-bank' && (
                            <>
                              <th className="p-2.5">Account Name</th>
                              <th className="p-2.5">Type</th>
                              <th className="p-2.5 text-right">Opening Balance</th>
                              <th className="p-2.5 text-right">Debit (Receipts)</th>
                              <th className="p-2.5 text-right">Credit (Payments)</th>
                              <th className="p-2.5 text-right font-bold text-[#420f48]">Closing Balance</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 text-zinc-600">
                        {filteredRows.length === 0 ? (
                          <tr>
                            <td colSpan={10} className="p-8 text-center text-zinc-400">
                              No records found for this period.
                            </td>
                          </tr>
                        ) : (
                          filteredRows.map((r: any, idx: number) => (
                            <tr key={r.id || idx} className="hover:bg-zinc-50/80 transition-colors">
                              <td className="p-2.5 text-center text-zinc-400">{idx + 1}</td>

                              {reportType === 'sales-party' && (
                                <>
                                  <td className="p-2.5 font-medium text-zinc-800">{r.partyName}</td>
                                  <td className="p-2.5 text-center">{r.invoiceCount}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.taxableValue)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.cgst)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.sgst)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.igst)}</td>
                                  <td className="p-2.5 text-right font-mono font-bold text-zinc-900 bg-purple-50/20">
                                    {formatCurrency(r.totalAmount)}
                                  </td>
                                  <td className="p-2.5 text-right font-mono text-rose-600 font-semibold">
                                    {formatCurrency(r.dueAmount)}
                                  </td>
                                </>
                              )}

                              {reportType === 'sales-invoice' && (
                                <>
                                  <td className="p-2.5 font-mono font-medium text-zinc-800">{r.invoiceNumber}</td>
                                  <td className="p-2.5">{r.invoiceDate}</td>
                                  <td className="p-2.5 font-medium">{r.partyName}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.taxableValue)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.cgst)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.sgst)}</td>
                                  <td className="p-2.5 text-right font-mono font-bold text-zinc-900 bg-purple-50/20">
                                    {formatCurrency(r.invoiceAmount)}
                                  </td>
                                  <td className="p-2.5 text-right font-mono text-rose-600">
                                    {formatCurrency(r.dueAmount)}
                                  </td>
                                  <td className="p-2.5 text-center">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                        r.paymentStatus === 'Paid'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      {r.paymentStatus || 'Unpaid'}
                                    </span>
                                  </td>
                                </>
                              )}

                              {(reportType === 'stock-summary' || reportType === 'low-stock') && (
                                <>
                                  <td className="p-2.5 font-medium text-zinc-800">{r.name}</td>
                                  <td className="p-2.5">{r.groupName}</td>
                                  <td className="p-2.5 text-center">{r.uom}</td>
                                  <td className="p-2.5 text-center font-mono">{r.hsnCode}</td>
                                  <td className="p-2.5 text-right font-mono font-semibold">{r.closingQty}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.valuationRate)}</td>
                                  <td className="p-2.5 text-right font-mono font-bold text-zinc-900 bg-purple-50/20">
                                    {formatCurrency(r.stockValue)}
                                  </td>
                                  <td className="p-2.5 text-center">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                        r.isLow ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                                      }`}
                                    >
                                      {r.status}
                                    </span>
                                  </td>
                                </>
                              )}

                              {(reportType === 'bill-profit' || reportType === 'item-profit') && (
                                <>
                                  <td className="p-2.5 font-mono font-medium text-zinc-800">{r.invoiceNumber}</td>
                                  <td className="p-2.5">{r.date}</td>
                                  <td className="p-2.5 font-medium">{r.partyName}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.saleAmount)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.estimatedCost)}</td>
                                  <td className="p-2.5 text-right font-mono font-bold text-emerald-700 bg-emerald-50/20">
                                    {formatCurrency(r.grossProfit)}
                                  </td>
                                  <td className="p-2.5 text-center font-semibold text-emerald-600">
                                    {r.marginPct}
                                  </td>
                                </>
                              )}

                              {(reportType.includes('ageing') || reportType.includes('outstanding')) && (
                                <>
                                  <td className="p-2.5 font-medium text-zinc-800">{r.name}</td>
                                  <td className="p-2.5 font-mono text-zinc-500">{r.gstin}</td>
                                  <td className="p-2.5 text-right font-mono font-bold text-zinc-900 bg-purple-50/20">
                                    {formatCurrency(r.totalDue)}
                                  </td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.bucket0_30)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.bucket31_60)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.bucket61_90)}</td>
                                  <td className="p-2.5 text-right font-mono text-rose-600 font-semibold">
                                    {formatCurrency(r.bucket90Plus)}
                                  </td>
                                </>
                              )}

                              {reportType === 'sales-monthly' && (
                                <>
                                  <td className="p-2.5 font-medium text-zinc-800">{r.month}</td>
                                  <td className="p-2.5 text-center">{r.count}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.taxable)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.tax)}</td>
                                  <td className="p-2.5 text-right font-mono font-bold text-[#420f48] bg-purple-50/20">
                                    {formatCurrency(r.total)}
                                  </td>
                                </>
                              )}

                              {reportType.includes('master') && (
                                <>
                                  <td className="p-2.5 font-medium text-zinc-800">{r.name}</td>
                                  <td className="p-2.5">{r.groupName}</td>
                                  <td className="p-2.5 font-mono">{r.gstin}</td>
                                  <td className="p-2.5 font-mono">{r.pan}</td>
                                  <td className="p-2.5 text-right font-mono font-semibold">{r.closingBalance}</td>
                                  <td className="p-2.5 text-center">
                                    <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[10px] font-semibold">
                                      {r.status}
                                    </span>
                                  </td>
                                </>
                              )}

                              {reportType === 'cash-bank' && (
                                <>
                                  <td className="p-2.5 font-medium text-zinc-800">{r.name}</td>
                                  <td className="p-2.5">
                                    <span className="px-1.5 py-0.5 bg-purple-50 text-[#420f48] rounded text-[10px] font-medium">
                                      {r.type}
                                    </span>
                                  </td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.openingBalance)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.debit)}</td>
                                  <td className="p-2.5 text-right font-mono">{formatCurrency(r.credit)}</td>
                                  <td className="p-2.5 text-right font-mono font-bold text-zinc-900 bg-purple-50/20">
                                    {formatCurrency(r.closingBalance)}
                                  </td>
                                </>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
        </div>
      )}
    </div>
  );
}
