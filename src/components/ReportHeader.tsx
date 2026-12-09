'use client';

import React from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Search,
  Calendar,
} from 'lucide-react';
import * as XLSX from 'xlsx';

interface ReportHeaderProps {
  title: string;
  category?: string;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  onRefresh: () => void;
  onExportExcel: () => void;
  exportLoading?: boolean;
}

export default function ReportHeader({
  title,
  category = 'Financial Report',
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  searchQuery,
  onSearchChange,
  onRefresh,
  onExportExcel,
  exportLoading = false,
}: ReportHeaderProps) {
  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="bg-white p-3.5 rounded-md border border-zinc-200 shadow-xs space-y-3 print:hidden">
      {/* Top Title & Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Link
            href="/company/reports/financial-reports"
            className="p-1 rounded hover:bg-zinc-100 text-zinc-600 transition-colors"
            title="Back to Reports Hub"
          >
            <ChevronLeft size={20} />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-zinc-800">{title}</h1>
              <span className="px-2 py-0.5 bg-[#420f48]/10 text-[#420f48] rounded text-[10px] font-bold uppercase tracking-wider">
                {category}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Live data from books of accounts • FY 2026 - 27
            </p>
          </div>
        </div>

        {/* Action Buttons: Excel, Print, Refresh */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExportExcel}
            disabled={exportLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet size={13} />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded text-xs font-semibold transition-colors cursor-pointer border border-zinc-200"
          >
            <Printer size={13} />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="p-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded transition-colors cursor-pointer border border-zinc-200"
            title="Reload Data"
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      {/* Filter Row: Date Range & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-zinc-50 border border-zinc-200 px-2 py-1 rounded text-zinc-600">
            <Calendar size={13} className="text-zinc-400" />
            <span className="text-[11px] text-zinc-400 font-medium">From:</span>
            <input
              type="text"
              value={startDate}
              onChange={(e) => onStartDateChange(e.target.value)}
              placeholder="01-04-2026"
              className="bg-transparent focus:outline-none w-24 text-xs font-medium text-zinc-700"
            />
          </div>
          <div className="flex items-center gap-1 bg-zinc-50 border border-zinc-200 px-2 py-1 rounded text-zinc-600">
            <Calendar size={13} className="text-zinc-400" />
            <span className="text-[11px] text-zinc-400 font-medium">To:</span>
            <input
              type="text"
              value={endDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              placeholder="31-03-2027"
              className="bg-transparent focus:outline-none w-24 text-xs font-medium text-zinc-700"
            />
          </div>
        </div>

        {/* Search */}
        <div className="relative min-w-[200px] flex-1 sm:flex-initial">
          <Search size={13} className="absolute left-2.5 top-2.5 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search in report..."
            className="w-full pl-8 pr-3 py-1.5 border border-zinc-200 rounded text-xs focus:outline-none focus:border-[#420f48] focus:ring-1 focus:ring-[#420f48]/20 transition-all"
          />
        </div>
      </div>
    </div>
  );
}
