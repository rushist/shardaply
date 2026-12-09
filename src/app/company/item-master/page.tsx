'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Search,
  Plus,
  FileSpreadsheet,
  Download,
  Edit3,
  Trash2,
  Columns,
  X,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useSyncRefresh } from '@/lib/useSyncRefresh';

interface ItemMasterData {
  id: string;
  name: string;
  group?: { id: string; name: string };
  itemType: string;
  primaryUom?: { id: string; name: string; uqc: string };
  description?: string | null;
  isGstApplicable: boolean;
  isRcmApplicable: boolean;
  gstRate: number;
  mrp: number;
  gstCessRate: number;
  hsnCode?: string | null;
  incomeLedger?: string | null;
  expenseLedger?: string | null;
  status: boolean;
  // Plywood dimensions
  customLengthDefault?: string | null;
  customWidthDefault?: string | null;
  customPcsDefault?: string | null;
  openingStockQty: number;
}

export default function ItemMasterPage() {
  const syncVersion = useSyncRefresh();
  const [items, setItems] = useState<ItemMasterData[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchGlobal, setSearchGlobal] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState(50);
  const [currentPage, setCurrentPage] = useState(1);

  // Column Selector Modal state
  const [showColumnModal, setShowColumnModal] = useState(false);
  const [columnSearch, setColumnSearch] = useState('');

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { alert('Choose a spreadsheet smaller than 5 MB.'); return; }
    let worker: Worker | undefined;
    try {
      const data = await file.arrayBuffer();
      worker = new Worker(new URL('../../../lib/spreadsheetImport.worker.ts', import.meta.url), { type: 'module' });
      const count = await new Promise<number>((resolve, reject) => {
        const timeout = setTimeout(() => { worker?.terminate(); reject(new Error('This spreadsheet took too long to read. Try a smaller file.')); }, 10_000);
        worker!.onmessage = (event: MessageEvent<{ count?: number; error?: string }>) => {
          clearTimeout(timeout);
          if (event.data.error) reject(new Error(event.data.error)); else resolve(event.data.count || 0);
        };
        worker!.onerror = () => { clearTimeout(timeout); reject(new Error('Failed to parse the spreadsheet.')); };
        worker!.postMessage(data, [data]);
      });
      if (!count) { alert('Excel file is empty'); return; }
      alert(`Successfully read ${count} items from Excel!`);
      fetchItems();
    } catch (error) { alert(error instanceof Error ? error.message : 'Failed to parse the spreadsheet.'); }
    finally { worker?.terminate(); }
  };

  // Visible columns state
  const [visibleColumns, setVisibleColumns] = useState({
    name: true,
    groupName: true,
    itemType: true,
    primaryUom: true,
    description: true,
    gstApplicable: true,
    rcmApplicable: true,
    gstRate: true,
    mrp: true,
    gstCessRate: true,
    hsnCode: true,
    incomeLedger: true,
    expenseLedger: true,
    // Custom plywood columns
    length: true,
    width: true,
    pcs: true,
    sqftKg: false,
    dozen: false,
  });

  const fetchItems = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      const res = await fetch('/api/items');
      const data = await res.json();
      if (Array.isArray(data)) {
        setItems(data);
      }
    } catch (err) {
      console.error('Failed to load items:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => fetchItems(false));
  }, [syncVersion]);

  const toggleStatus = async (id: string, currentStatus: boolean) => {
    try {
      const res = await fetch(`/api/items/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: !currentStatus }),
      });
      if (res.ok) {
        setItems((prev) =>
          prev.map((i) => (i.id === id ? { ...i, status: !currentStatus } : i))
        );
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteItem = async (id: string) => {
    if (!confirm('Are you sure you want to delete this item?')) return;
    try {
      const res = await fetch(`/api/items/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setItems((prev) => prev.filter((i) => i.id !== id));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleExportExcel = () => {
    const dataToExport = items.map((i) => ({
      'Item Name': i.name,
      'Group Name': i.group?.name || '',
      'Item Type': i.itemType,
      'Primary UOM': i.primaryUom?.name || '',
      Description: i.description || '',
      'GST Applicable': i.isGstApplicable ? 'Yes' : 'No',
      'GST Rate': `${i.gstRate}%`,
      MRP: `₹${i.mrp.toFixed(2)}`,
      Status: i.status ? 'Active' : 'Inactive',
    }));
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Items');
    XLSX.writeFile(workbook, `Items_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const filteredItems = items.filter((i) => {
    const matchGlobal =
      !searchGlobal ||
      i.name.toLowerCase().includes(searchGlobal.toLowerCase()) ||
      (i.group?.name || '').toLowerCase().includes(searchGlobal.toLowerCase()) ||
      (i.hsnCode || '').toLowerCase().includes(searchGlobal.toLowerCase());

    const matchStatus =
      statusFilter === 'All'
        ? true
        : statusFilter === 'Active'
        ? i.status === true
        : i.status === false;

    return matchGlobal && matchStatus;
  });

  const totalEntries = filteredItems.length;
  const paginatedItems = filteredItems.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );
  const totalPages = Math.ceil(totalEntries / pageSize) || 1;

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(filteredItems.map((i) => i.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedColCount = Object.values(visibleColumns).filter(Boolean).length;

  return (
    <div className="p-4 space-y-3">
      {/* Top Filter & Buttons Bar (Matching Screenshot 3) */}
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

          {/* Status Dropdown */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
          >
            <option value="All">Status: All</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>

          {/* Column Selector Button */}
          <button
            onClick={() => setShowColumnModal(true)}
            className="flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-zinc-50 text-[#420f48] border border-[#420f48] rounded text-xs font-semibold shadow-xs"
          >
            <SlidersHorizontal size={12} />
            <span>Column Selector</span>
          </button>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {/* Item + Button */}
          <Link
            href="/company/item-master/create"
            className="flex items-center gap-1 px-3 py-1 bg-[#420f48] hover:bg-[#53145a] text-white rounded text-xs font-semibold shadow-xs"
          >
            <span>Item</span> <Plus size={13} />
          </Link>

          {/* Excel Import */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleImportExcel}
            accept=".xlsx, .xls, .csv"
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-3 py-1 bg-[#10b981] hover:bg-[#059669] text-white rounded text-xs font-semibold shadow-xs cursor-pointer"
          >
            <FileSpreadsheet size={13} />
            <span>Excel Import</span>
          </button>

          {/* Excel Export */}
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1 px-3 py-1 bg-[#ea580c] hover:bg-[#c2410c] text-white rounded text-xs font-semibold shadow-xs"
          >
            <Download size={13} />
            <span>Excel Export</span>
          </button>
        </div>
      </div>

      {/* Main Items Table */}
      <div className="bg-white border border-zinc-200 rounded-b-md shadow-xs overflow-hidden">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Items table">
          <table className="w-full text-left text-xs border-separate border-spacing-0 lg:border-collapse min-w-[1200px]">
            <thead>
              {/* Header Titles */}
              <tr className="bg-[#420f48] text-white font-semibold">
                <th className="py-2 px-2 text-center w-10 border-r border-[#521559]">
                  <input
                    type="checkbox"
                    checked={
                      filteredItems.length > 0 &&
                      selectedIds.length === filteredItems.length
                    }
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                  />
                </th>
                {visibleColumns.name && (
                  <th scope="col" className="py-2.5 px-3 border-r border-[#521559] max-lg:sticky max-lg:left-0 max-lg:z-10 max-lg:w-[min(40vw,10rem)] max-lg:bg-[#420f48]">
                    Name
                  </th>
                )}
                {visibleColumns.groupName && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">Group Name</th>
                )}
                {visibleColumns.itemType && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">Item Type</th>
                )}
                {visibleColumns.primaryUom && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">Primary UOM</th>
                )}
                {visibleColumns.description && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">Description</th>
                )}
                {visibleColumns.length && (
                  <th className="py-2.5 px-3 border-r border-[#521559] bg-[#350b3a]">
                    Length
                  </th>
                )}
                {visibleColumns.width && (
                  <th className="py-2.5 px-3 border-r border-[#521559] bg-[#350b3a]">
                    Width
                  </th>
                )}
                {visibleColumns.pcs && (
                  <th className="py-2.5 px-3 border-r border-[#521559] bg-[#350b3a]">
                    Pcs
                  </th>
                )}
                {visibleColumns.gstApplicable && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">GST Applicable</th>
                )}
                {visibleColumns.rcmApplicable && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">RCM Applicable</th>
                )}
                {visibleColumns.gstRate && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">GST Rate</th>
                )}
                {visibleColumns.mrp && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">MRP</th>
                )}
                {visibleColumns.gstCessRate && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">GST CESS Rate</th>
                )}
                {visibleColumns.hsnCode && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">HSN Code</th>
                )}
                {visibleColumns.incomeLedger && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">Income Ledger</th>
                )}
                {visibleColumns.expenseLedger && (
                  <th className="py-2.5 px-3 border-r border-[#521559]">Expense Ledger</th>
                )}
                <th className="py-2.5 px-2 text-center border-r border-[#521559] w-14">
                  Status
                </th>
                <th className="py-2.5 px-2 text-center w-20">Action</th>
              </tr>

              {/* Column Filter Row */}
              <tr className="bg-zinc-100 border-b border-zinc-200">
                <th className="p-1 border-r border-zinc-200"></th>
                {visibleColumns.name && (
                  <th className="p-1 border-r border-zinc-200 font-normal max-lg:sticky max-lg:left-0 max-lg:z-10 max-lg:bg-zinc-100">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                {visibleColumns.groupName && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                {visibleColumns.itemType && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                {visibleColumns.primaryUom && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                {visibleColumns.description && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                {visibleColumns.length && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <span className="text-[10px] text-zinc-400 block px-1">Search</span>
                  </th>
                )}
                {visibleColumns.width && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <span className="text-[10px] text-zinc-400 block px-1">Search</span>
                  </th>
                )}
                {visibleColumns.pcs && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <span className="text-[10px] text-zinc-400 block px-1">Search</span>
                  </th>
                )}
                {visibleColumns.gstApplicable && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                {visibleColumns.rcmApplicable && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                {visibleColumns.gstRate && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                {visibleColumns.mrp && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <span className="text-[10px] text-zinc-400 block px-1">Search</span>
                  </th>
                )}
                {visibleColumns.gstCessRate && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <span className="text-[10px] text-zinc-400 block px-1">Search</span>
                  </th>
                )}
                {visibleColumns.hsnCode && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                {visibleColumns.incomeLedger && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                {visibleColumns.expenseLedger && (
                  <th className="p-1 border-r border-zinc-200 font-normal">
                    <input
                      type="text"
                      placeholder="Search"
                      className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white"
                    />
                  </th>
                )}
                <th className="p-1 border-r border-zinc-200"></th>
                <th className="p-1"></th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={20} className="py-8 text-center text-zinc-500">
                    Loading items...
                  </td>
                </tr>
              ) : paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={20} className="py-8 text-center text-zinc-500">
                    No items found.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item, idx) => (
                  <tr
                    key={item.id}
                    className={`border-b border-zinc-200 hover:bg-purple-50 max-lg:[&>td]:border-b max-lg:[&>td]:border-b-zinc-200 transition-colors ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-[#fafafa]'
                    }`}
                  >
                    <td className="py-2 px-2 text-center border-r border-zinc-100">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={() => handleSelectOne(item.id)}
                        className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                      />
                    </td>
                    {visibleColumns.name && (
                      <td className="py-2 px-3 font-semibold text-zinc-800 border-r border-zinc-100 max-lg:sticky max-lg:left-0 max-lg:z-10 max-lg:bg-inherit max-lg:border-r-zinc-300">
                        <span className="max-lg:block max-lg:max-w-[min(34vw,9rem)] max-lg:[overflow-wrap:anywhere]">{item.name}</span>
                      </td>
                    )}
                    {visibleColumns.groupName && (
                      <td className="py-2 px-3 text-zinc-600 border-r border-zinc-100">
                        {item.group?.name || 'Default Group'}
                      </td>
                    )}
                    {visibleColumns.itemType && (
                      <td className="py-2 px-3 text-zinc-600 border-r border-zinc-100">
                        {item.itemType}
                      </td>
                    )}
                    {visibleColumns.primaryUom && (
                      <td className="py-2 px-3 text-zinc-700 font-medium border-r border-zinc-100">
                        {item.primaryUom?.name || '-'}
                      </td>
                    )}
                    {visibleColumns.description && (
                      <td className="py-2 px-3 text-zinc-500 border-r border-zinc-100 truncate max-w-[120px]">
                        {item.description || '-'}
                      </td>
                    )}
                    {visibleColumns.length && (
                      <td className="py-2 px-3 text-zinc-700 border-r border-zinc-100">
                        {item.customLengthDefault || '-'}
                      </td>
                    )}
                    {visibleColumns.width && (
                      <td className="py-2 px-3 text-zinc-700 border-r border-zinc-100">
                        {item.customWidthDefault || '-'}
                      </td>
                    )}
                    {visibleColumns.pcs && (
                      <td className="py-2 px-3 text-zinc-700 border-r border-zinc-100">
                        {item.customPcsDefault || '-'}
                      </td>
                    )}
                    {visibleColumns.gstApplicable && (
                      <td className="py-2 px-3 text-zinc-700 border-r border-zinc-100">
                        {item.isGstApplicable ? 'Yes' : 'No'}
                      </td>
                    )}
                    {visibleColumns.rcmApplicable && (
                      <td className="py-2 px-3 text-zinc-700 border-r border-zinc-100">
                        {item.isRcmApplicable ? 'Yes' : 'No'}
                      </td>
                    )}
                    {visibleColumns.gstRate && (
                      <td className="py-2 px-3 text-zinc-700 border-r border-zinc-100 font-medium">
                        {item.isGstApplicable ? `${item.gstRate}%` : 'NA'}
                      </td>
                    )}
                    {visibleColumns.mrp && (
                      <td className="py-2 px-3 text-zinc-800 font-semibold border-r border-zinc-100">
                        ₹{item.mrp}
                      </td>
                    )}
                    {visibleColumns.gstCessRate && (
                      <td className="py-2 px-3 text-zinc-500 border-r border-zinc-100">
                        {item.gstCessRate ? `${item.gstCessRate}%` : '-'}
                      </td>
                    )}
                    {visibleColumns.hsnCode && (
                      <td className="py-2 px-3 text-zinc-600 border-r border-zinc-100 font-mono text-[11px]">
                        {item.hsnCode || '-'}
                      </td>
                    )}
                    {visibleColumns.incomeLedger && (
                      <td className="py-2 px-3 text-zinc-600 border-r border-zinc-100">
                        {item.incomeLedger || 'Sale'}
                      </td>
                    )}
                    {visibleColumns.expenseLedger && (
                      <td className="py-2 px-3 text-zinc-600 border-r border-zinc-100">
                        {item.expenseLedger || 'Purchase'}
                      </td>
                    )}
                    <td className="py-2 px-2 text-center border-r border-zinc-100">
                      <button
                        onClick={() => toggleStatus(item.id, item.status)}
                        className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors mx-auto ${
                          item.status ? 'bg-[#420f48]' : 'bg-zinc-300'
                        }`}
                      >
                        <div
                          className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                            item.status ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </td>
                    <td className="py-2 px-2 text-center">
                      <div className="flex items-center justify-center gap-1.5 text-zinc-500">
                        <Link
                          href={`/company/item-master/create?id=${item.id}`}
                          className="hover:text-[#420f48] p-1 rounded hover:bg-zinc-100"
                        >
                          <Edit3 size={13} />
                        </Link>
                        <button
                          onClick={() => handleDeleteItem(item.id)}
                          className="hover:text-red-600 p-1 rounded hover:bg-zinc-100"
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
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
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
              className="p-1.5 border border-zinc-300 rounded hover:bg-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft size={13} />
            </button>
            <span className="px-2.5 py-1 bg-[#420f48] text-white rounded font-semibold text-xs">
              {currentPage}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="p-1.5 border border-zinc-300 rounded hover:bg-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Column Selector Modal (Exact replica of Screenshot 4) */}
      {showColumnModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden border border-zinc-200 max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200">
              <div className="flex items-center gap-3">
                <div className="p-1.5 bg-purple-50 text-[#420f48] rounded">
                  <Columns size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-base text-zinc-800">Column Selector</h3>
                  <p className="text-[11px] text-zinc-500">
                    Choose the columns you want to display in the report.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2 text-zinc-400" size={13} />
                  <input
                    type="text"
                    placeholder="Search columns..."
                    value={columnSearch}
                    onChange={(e) => setColumnSearch(e.target.value)}
                    className="pl-8 pr-3 py-1 text-xs border border-zinc-300 rounded bg-zinc-50 w-36 focus:outline-none focus:border-[#420f48]"
                  />
                </div>
                <button
                  onClick={() => setShowColumnModal(false)}
                  className="text-zinc-400 hover:text-zinc-700"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
              {/* Section 1: Transaction Columns */}
              <div className="border border-zinc-200 rounded-lg p-4 bg-zinc-50/50">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-200 mb-3">
                  <span className="font-bold text-zinc-800">Transaction Columns</span>
                  <span className="text-[11px] text-zinc-500">Standard columns</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.name}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, name: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">Name</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.groupName}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, groupName: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">Group Name</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.itemType}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, itemType: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">Item Type</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.primaryUom}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, primaryUom: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">Primary UOM</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.description}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, description: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">Description</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.gstApplicable}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, gstApplicable: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">GST Applicable</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.rcmApplicable}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, rcmApplicable: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">RCM Applicable</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.gstRate}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, gstRate: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">GST Rate</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.mrp}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, mrp: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">MRP</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.hsnCode}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, hsnCode: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">HSN Code</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.incomeLedger}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, incomeLedger: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">Income Ledger</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.expenseLedger}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, expenseLedger: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-700">Expense Ledger</span>
                  </label>
                </div>
              </div>

              {/* Section 2: Item Custom Column Selector (Plywood & Hardware Dimensions!) */}
              <div className="border border-purple-200 rounded-lg p-4 bg-purple-50/30">
                <div className="flex items-center justify-between pb-3 border-b border-purple-200 mb-3">
                  <span className="font-bold text-[#420f48]">
                    Item Custom Column Selector (Plywood & Hardware)
                  </span>
                  <span className="text-[11px] text-purple-700 font-medium">Custom dimensions</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.length}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, length: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-800 font-medium">Length</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.width}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, width: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-800 font-medium">Width</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.pcs}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, pcs: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-800 font-medium">Pcs</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleColumns.dozen}
                      onChange={(e) =>
                        setVisibleColumns({ ...visibleColumns, dozen: e.target.checked })
                      }
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span className="text-zinc-800 font-medium">Dozen</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between px-6 py-3 border-t border-zinc-200 bg-zinc-50">
              <span className="text-xs text-zinc-500 font-medium">
                {selectedColCount} columns selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowColumnModal(false)}
                  className="px-4 py-1.5 text-xs text-zinc-600 hover:bg-zinc-200 rounded border border-zinc-300 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => setShowColumnModal(false)}
                  className="px-5 py-1.5 text-xs bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold shadow-xs"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
