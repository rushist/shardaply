'use client';

import React, { useState, useEffect } from 'react';
import { Search, Plus, FileSpreadsheet, Edit3, Trash2, X, ChevronLeft, ChevronRight } from 'lucide-react';

interface ItemGroupItem {
  id: string;
  name: string;
  parentGroupId?: string | null;
  parentGroup?: { name: string } | null;
}

export default function ItemMasterGroupsPage() {
  const [groups, setGroups] = useState<ItemGroupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [parentFilter, setParentFilter] = useState('');
  const [pageSize, setPageSize] = useState(50);
  const [currentPage, setCurrentPage] = useState(1);

  // Add Group Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newParentGroupId, setNewParentGroupId] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchGroups = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/item-groups');
      const data = await res.json();
      if (Array.isArray(data)) {
        setGroups(data);
      }
    } catch (err) {
      console.error('Failed to load item groups:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGroups();
  }, []);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) {
      setErrorMsg('Group Name is required');
      return;
    }

    try {
      setSaving(true);
      setErrorMsg('');
      const res = await fetch('/api/item-groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newGroupName,
          parentGroupId: newParentGroupId || null,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to create group');
      }

      setNewGroupName('');
      setNewParentGroupId('');
      setShowAddModal(false);
      fetchGroups();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const filteredGroups = groups.filter((g) => {
    const matchName = g.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchParent = (g.parentGroup?.name || '')
      .toLowerCase()
      .includes(parentFilter.toLowerCase());
    return matchName && matchParent;
  });

  const totalEntries = filteredGroups.length;
  const paginatedGroups = filteredGroups.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );
  const totalPages = Math.ceil(totalEntries / pageSize) || 1;

  return (
    <div className="p-4 space-y-3">
      {/* Top Header & Actions Bar (Matching Screenshot 5) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-t-md shadow-xs border border-zinc-200">
        <h2 className="text-base font-bold text-zinc-800">Item Master Groups</h2>

        <div className="flex items-center gap-2">
          {/* Global Search Input */}
          <div className="relative">
            <Search className="absolute left-2.5 top-2 text-zinc-400" size={14} />
            <input
              type="text"
              placeholder="Search..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 pr-3 py-1 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] w-48 bg-zinc-50"
            />
          </div>

          {/* Group + Button */}
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1 px-3 py-1 bg-[#420f48] hover:bg-[#53145a] text-white rounded text-xs font-semibold shadow-xs"
          >
            <span>Group</span> <Plus size={13} />
          </button>

          {/* Excel Import Button */}
          <button className="flex items-center gap-1 px-3 py-1 bg-[#10b981] hover:bg-[#059669] text-white rounded text-xs font-semibold shadow-xs">
            <FileSpreadsheet size={13} />
            <span>Excel Import</span>
          </button>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white border border-zinc-200 rounded-b-md shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              {/* Header Titles */}
              <tr className="bg-[#420f48] text-white font-semibold">
                <th className="py-2.5 px-3 border-r border-[#521559] w-1/2">
                  <div className="flex items-center justify-between">
                    <span>Name</span>
                    <span className="text-[10px] opacity-70">▲▼</span>
                  </div>
                </th>
                <th className="py-2.5 px-3 border-r border-[#521559] w-1/3">
                  <div className="flex items-center justify-between">
                    <span>Parent Group</span>
                    <span className="text-[10px] opacity-70">▲▼</span>
                  </div>
                </th>
                <th className="py-2.5 px-3 text-center w-24">Action</th>
              </tr>

              {/* Column Filter Inputs */}
              <tr className="bg-zinc-100 border-b border-zinc-200">
                <th className="p-1.5 border-r border-zinc-200 font-normal">
                  <input
                    type="text"
                    placeholder="Search Name"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
                  />
                </th>
                <th className="p-1.5 border-r border-zinc-200 font-normal">
                  <input
                    type="text"
                    placeholder="Search Parent Group"
                    value={parentFilter}
                    onChange={(e) => setParentFilter(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
                  />
                </th>
                <th className="p-1.5 bg-zinc-100"></th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-zinc-500">
                    Loading item groups...
                  </td>
                </tr>
              ) : paginatedGroups.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-zinc-500">
                    No item groups found.
                  </td>
                </tr>
              ) : (
                paginatedGroups.map((group, idx) => (
                  <tr
                    key={group.id}
                    className={`border-b border-zinc-200 hover:bg-purple-50/40 transition-colors ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-[#fafafa]'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-medium text-zinc-800 border-r border-zinc-100">
                      {group.name}
                    </td>
                    <td className="py-2.5 px-3 text-zinc-600 border-r border-zinc-100">
                      {group.parentGroup?.name || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <div className="flex items-center justify-center gap-2 text-zinc-500">
                        <button
                          title="Edit Group"
                          className="hover:text-[#420f48] p-1 rounded hover:bg-zinc-100"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          title="Delete Group"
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

        {/* Pagination Footer (Matching Screenshot 5) */}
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
              {Math.min(currentPage * pageSize, totalEntries)} of {totalEntries} entries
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

      {/* Add Item Group Modal (Replicating modal in Screenshot 5) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md overflow-hidden border border-zinc-200 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200">
              <h3 className="font-bold text-sm text-[#420f48]">Add Group</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreateGroup} className="p-5 space-y-4">
              {errorMsg && (
                <div className="p-2 text-xs text-red-600 bg-red-50 rounded border border-red-200">
                  {errorMsg}
                </div>
              )}

              {/* Group Name Field */}
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Group Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Marine Plywood, Screws"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] focus:ring-1 focus:ring-[#420f48]"
                  autoFocus
                />
              </div>

              {/* Parent Group Field */}
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Parent Group <span className="text-red-500">*</span>
                </label>
                <select
                  value={newParentGroupId}
                  onChange={(e) => setNewParentGroupId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-white"
                >
                  <option value="">Select Parent Group (Root)</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-1.5 text-xs bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold shadow-xs disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded border border-zinc-300 font-medium"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
