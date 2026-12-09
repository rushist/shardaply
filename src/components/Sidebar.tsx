'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  FolderKanban,
  ChevronRight,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Receipt,
  FileSpreadsheet,
  Settings,
  Users,
  Building2,
  HardDrive,
  Sparkles,
  Plus,
  Boxes,
  PackagePlus,
  ShoppingCart,
  FileText,
  Truck,
  BookOpen,
} from 'lucide-react';

export default function Sidebar({ onClose }: { onClose?: () => void }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [masterOpen, setMasterOpen] = useState(false);
  const [accountMasterOpen, setAccountMasterOpen] = useState(false);
  const [itemMasterOpen, setItemMasterOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);

  const isAccountMasterActive =
    pathname.startsWith('/company/groups') || pathname.startsWith('/company/ledgers');
  const isItemMasterActive =
    pathname.startsWith('/company/item-master') ||
    pathname.startsWith('/company/unit-of-msrmnt') ||
    pathname.startsWith('/company/item-master-groups');

  const isReportsActive = pathname.startsWith('/company/reports');

  return (
    <aside
      className={`${
        onClose ? 'w-full h-full' : collapsed ? 'w-16 h-full' : 'w-64 h-full'
      } bg-[#420f48] text-white flex flex-col shrink-0 transition-all duration-200 select-none text-xs border-r border-[#320737] z-20`}
    >
      {/* Sidebar Top Toggle */}
      <div className="flex items-center justify-between px-3 py-3 border-b border-[#52135a]/50">
        {!collapsed && (
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center font-bold text-white text-[11px]">
              ST
            </div>
            <span className="font-semibold text-white tracking-wide text-[13px] truncate">
              ERP System
            </span>
          </div>
        )}
        {!onClose && <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="p-1 hover:bg-[#52135a] rounded text-zinc-300 hover:text-white ml-auto cursor-pointer"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
        </button>}
      </div>

      {/* Nav List */}
      <nav aria-label="Workspace" onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a[href]')) onClose?.();
      }} className={`flex-1 overflow-y-auto overscroll-contain py-2 px-1 space-y-0.5 ${
        onClose ? '[&_a]:min-h-11 [&_a]:flex [&_a]:items-center [&_button]:min-h-11 text-sm' : ''
      }`}>
        {/* Dashboard */}
        <Link
          href="/company/dashboard"
          aria-current={pathname === '/company/dashboard' ? 'page' : undefined}
          className={`flex items-center gap-2.5 px-3 py-2 rounded font-medium transition-colors ${
            pathname === '/company/dashboard'
              ? 'bg-[#ea580c] text-white shadow-sm'
              : 'text-zinc-200 hover:bg-[#53145a]'
          }`}
        >
          <LayoutDashboard size={15} />
          {!collapsed && <span>Dashboard</span>}
        </Link>

        {/* Core Operations: Items (+), Sales (+), Purchase (+), Estimate (+), Delivery Challan (+) */}
        <div className="py-1 space-y-0.5 border-y border-[#52135a]/40 my-1">
          {/* Items */}
          <div
            className={`flex items-center justify-between px-3 py-1.5 rounded font-medium transition-colors ${
              pathname === '/company/item-master' || pathname === '/company/item-master/create'
                ? 'bg-[#ea580c] text-white shadow-sm'
                : 'text-zinc-200 hover:bg-[#53145a] hover:text-white'
            }`}
            data-contrast-selected={(pathname === '/company/item-master' || pathname === '/company/item-master/create') || undefined}
            title="Items"
          >
            <Link
              href="/company/item-master"
              className="flex items-center gap-2.5 flex-1 min-w-0"
            >
              <Boxes size={15} className="text-amber-400 shrink-0" />
              {!collapsed && <span className="truncate">Items</span>}
            </Link>
            {!collapsed && (
              <div className="flex items-center pl-1.5 ml-1.5 border-l border-white/20">
                <Link
                  href="/company/item-master/create"
                  title="Add Item"
                  className="text-zinc-300 hover:text-white p-0.5 hover:bg-white/20 rounded transition-colors"
                >
                  <Plus size={13} />
                </Link>
              </div>
            )}
          </div>

          {/* Sales */}
          <div
            className={`flex items-center justify-between px-3 py-1.5 rounded font-medium transition-colors ${
              pathname === '/company/sales' || pathname === '/company/sales/create'
                ? 'bg-[#ea580c] text-white shadow-sm'
                : 'text-zinc-200 hover:bg-[#53145a] hover:text-white'
            }`}
            data-contrast-selected={(pathname === '/company/sales' || pathname === '/company/sales/create') || undefined}
            title="Sales"
          >
            <Link
              href="/company/sales"
              className="flex items-center gap-2.5 flex-1 min-w-0"
            >
              <Receipt size={15} className="text-blue-400 shrink-0" />
              {!collapsed && <span className="truncate">Sales</span>}
            </Link>
            {!collapsed && (
              <div className="flex items-center pl-1.5 ml-1.5 border-l border-white/20">
                <Link
                  href="/company/sales/create"
                  title="Create Sale Bill"
                  className="text-zinc-300 hover:text-white p-0.5 hover:bg-white/20 rounded transition-colors"
                >
                  <Plus size={13} />
                </Link>
              </div>
            )}
          </div>

          {/* Purchase */}
          <div
            className={`flex items-center justify-between px-3 py-1.5 rounded font-medium transition-colors ${
              pathname.startsWith('/company/purchases')
                ? 'bg-[#ea580c] text-white shadow-sm'
                : 'text-zinc-200 hover:bg-[#53145a] hover:text-white'
            }`}
            data-contrast-selected={pathname.startsWith('/company/purchases') || undefined}
            title="Purchase"
          >
            <Link
              href="/company/purchases"
              className="flex items-center gap-2.5 flex-1 min-w-0"
            >
              <ShoppingCart size={15} className="text-rose-400 shrink-0" />
              {!collapsed && <span className="truncate">Purchase</span>}
            </Link>
            {!collapsed && (
              <div className="flex items-center pl-1.5 ml-1.5 border-l border-white/20">
                <Link
                  href="/company/purchases"
                  title="Create Purchase"
                  className="text-zinc-300 hover:text-white p-0.5 hover:bg-white/20 rounded transition-colors"
                >
                  <Plus size={13} />
                </Link>
              </div>
            )}
          </div>

          {/* Estimate / Quote */}
          <div
            className={`flex items-center justify-between px-3 py-1.5 rounded font-medium transition-colors ${
              pathname.startsWith('/company/income-estimate-quote')
                ? 'bg-[#ea580c] text-white shadow-sm'
                : 'text-zinc-200 hover:bg-[#53145a] hover:text-white'
            }`}
            data-contrast-selected={pathname.startsWith('/company/income-estimate-quote') || undefined}
            title="Estimate / Quote"
          >
            <Link
              href="/company/income-estimate-quote"
              className="flex items-center gap-2.5 flex-1 min-w-0"
            >
              <FileText size={15} className="text-cyan-400 shrink-0" />
              {!collapsed && <span className="truncate">Estimate / Quote</span>}
            </Link>
            {!collapsed && (
              <div className="flex items-center pl-1.5 ml-1.5 border-l border-white/20">
                <Link
                  href="/company/income-estimate-quote/create"
                  title="Create Estimate / Quote"
                  className="text-zinc-300 hover:text-white p-0.5 hover:bg-white/20 rounded transition-colors"
                >
                  <Plus size={13} />
                </Link>
              </div>
            )}
          </div>

          {/* Delivery Challan */}
          <div
            className={`flex items-center justify-between px-3 py-1.5 rounded font-medium transition-colors ${
              pathname.startsWith('/company/delivery-challans')
                ? 'bg-[#ea580c] text-white shadow-sm'
                : 'text-zinc-200 hover:bg-[#53145a] hover:text-white'
            }`}
            data-contrast-selected={pathname.startsWith('/company/delivery-challans') || undefined}
            title="Delivery Challan"
          >
            <Link
              href="/company/delivery-challans"
              className="flex items-center gap-2.5 flex-1 min-w-0"
            >
              <Truck size={15} className="text-teal-400 shrink-0" />
              {!collapsed && <span className="truncate">Delivery Challan</span>}
            </Link>
            {!collapsed && (
              <div className="flex items-center pl-1.5 ml-1.5 border-l border-white/20">
                <Link
                  href="/company/delivery-challans/create"
                  title="Create Delivery Challan"
                  aria-label="Create Delivery Challan"
                  className="text-zinc-300 hover:text-white p-0.5 hover:bg-white/20 rounded transition-colors"
                >
                  <Plus size={13} />
                </Link>
              </div>
            )}
          </div>
          <Link
            href="/company/ledgers"
            title="Ledgers"
            aria-label="Ledgers"
            aria-current={pathname === '/company/ledgers' ? 'page' : undefined}
            className={`flex items-center gap-2.5 px-3 py-1.5 rounded font-medium transition-colors ${
              pathname === '/company/ledgers'
                ? 'bg-[#ea580c] text-white shadow-sm'
                : 'text-zinc-200 hover:bg-[#53145a] hover:text-white'
            }`}
          >
            <BookOpen size={15} className="shrink-0 text-amber-200" aria-hidden="true" />
            {!collapsed && <span>Ledgers</span>}
          </Link>
        </div>

        {/* Master Section */}
        <div>
          <button
            type="button"
            onClick={() => setMasterOpen(!masterOpen)}
            data-contrast-selected={(masterOpen && (isAccountMasterActive || isItemMasterActive)) || undefined}
            className={`w-full flex items-center justify-between px-3 py-2 rounded font-medium transition-colors cursor-pointer ${
              masterOpen && (isAccountMasterActive || isItemMasterActive)
                ? 'bg-[#ea580c] text-white'
                : 'text-zinc-200 hover:bg-[#53145a]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <FolderKanban size={15} />
              {!collapsed && <span>Master</span>}
            </div>
            {!collapsed && (masterOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
          </button>

          {masterOpen && !collapsed && (
            <div className="pl-3 pr-1 py-1 space-y-0.5 bg-[#370a3c]/60 rounded-md my-0.5">
              {/* Account Master Accordion */}
              <div>
                <button
                  type="button"
                  onClick={() => setAccountMasterOpen(!accountMasterOpen)}
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded transition-colors cursor-pointer ${
                    isAccountMasterActive
                      ? 'bg-[#5a1662] text-amber-300 font-medium'
                      : 'text-zinc-300 hover:bg-[#4d1254]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                    <span>Account Master</span>
                  </div>
                  {accountMasterOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>

                {accountMasterOpen && (
                  <div className="pl-4 pr-1 py-1 space-y-0.5 border-l border-[#611969] ml-3 mt-0.5">
                    <Link
                      href="/company/groups"
                      className={`block px-2.5 py-1.5 rounded text-[11px] transition-colors ${
                        pathname === '/company/groups'
                          ? 'bg-white/20 text-white font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      Groups
                    </Link>
                    <Link
                      href="/company/ledgers"
                      className={`block px-2.5 py-1.5 rounded text-[11px] transition-colors ${
                        pathname === '/company/ledgers'
                          ? 'bg-white/20 text-white font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      Ledgers
                    </Link>
                  </div>
                )}
              </div>

              {/* Item Master Accordion */}
              <div>
                <button
                  type="button"
                  onClick={() => setItemMasterOpen(!itemMasterOpen)}
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded transition-colors cursor-pointer ${
                    isItemMasterActive
                      ? 'bg-[#5a1662] text-amber-300 font-medium'
                      : 'text-zinc-300 hover:bg-[#4d1254]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-orange-400"></span>
                    <span>Item Master</span>
                  </div>
                  {itemMasterOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>

                {itemMasterOpen && (
                  <div className="pl-4 pr-1 py-1 space-y-0.5 border-l border-[#611969] ml-3 mt-0.5">
                    <Link
                      href="/company/item-master-groups"
                      className={`block px-2.5 py-1.5 rounded text-[11px] transition-colors ${
                        pathname === '/company/item-master-groups'
                          ? 'bg-white/20 text-white font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      Item Master Groups
                    </Link>
                    <Link
                      href="/company/unit-of-msrmnt"
                      className={`block px-2.5 py-1.5 rounded text-[11px] transition-colors ${
                        pathname === '/company/unit-of-msrmnt'
                          ? 'bg-white/20 text-white font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      Unit of Measurement
                    </Link>
                    <Link
                      href="/company/item-master"
                      className={`block px-2.5 py-1.5 rounded text-[11px] transition-colors ${
                        pathname === '/company/item-master'
                          ? 'bg-white/20 text-white font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      Items
                    </Link>
                    <Link
                      href="/company/item-master/create"
                      className={`block px-2.5 py-1.5 rounded text-[11px] transition-colors ${
                        pathname === '/company/item-master/create'
                          ? 'bg-white/20 text-white font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      Add Item +
                    </Link>
                  </div>
                )}
              </div>

              <Link
                href="/company/item-master-groups"
                className="block px-3 py-1.5 text-zinc-400 text-[11px] hover:text-zinc-200 transition-colors"
              >
                • More Masters
              </Link>
            </div>
          )}
        </div>

        {/* AI Agents (New Badge) */}
        <Link
          href="/company/ai-agents"
          aria-current={pathname === '/company/ai-agents' ? 'page' : undefined}
          className={`flex items-center justify-between px-3 py-2 rounded transition-colors ${
            pathname === '/company/ai-agents'
              ? 'bg-[#ea580c] text-white shadow-sm font-semibold'
              : 'text-zinc-200 hover:bg-[#53145a]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Sparkles size={15} className="text-amber-400" />
            {!collapsed && <span>AI Copilot</span>}
          </div>
          {!collapsed && (
            <span className="bg-[#ea580c] text-white text-[9px] font-bold px-1.5 py-0.2 rounded uppercase">
              New
            </span>
          )}
        </Link>

        {/* Reports Section */}
        <div>
          <button
            type="button"
            onClick={() => setReportsOpen(!reportsOpen)}
            data-contrast-selected={isReportsActive || undefined}
            className={`w-full flex items-center justify-between px-3 py-2 rounded font-medium transition-colors cursor-pointer ${
              isReportsActive ? 'bg-[#ea580c] text-white' : 'text-zinc-200 hover:bg-[#53145a]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet size={15} />
              {!collapsed && <span>Reports</span>}
            </div>
            {!collapsed && (reportsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
          </button>
          {reportsOpen && !collapsed && (
            <div className="pl-6 pr-2 py-1 space-y-1 text-zinc-300 text-[11px]">
              <Link
                href="/company/reports/financial-reports"
                className={`block py-1 hover:text-white ${
                  pathname === '/company/reports/financial-reports'
                    ? 'text-white font-bold'
                    : ''
                }`}
              >
                Financial Reports (Hub)
              </Link>
              <Link
                href="/company/reports/trial-balance"
                className="block py-1 hover:text-white"
              >
                Trial Balance
              </Link>
              <Link
                href="/company/reports/balance-sheet"
                className="block py-1 hover:text-white"
              >
                Balance Sheet
              </Link>
              <Link
                href="/company/reports/stock-summary"
                className="block py-1 hover:text-white"
              >
                Stock Summary
              </Link>
              <Link
                href="/company/reports/sales-monthly"
                className="block py-1 hover:text-white"
              >
                Tax Reports (GST Monthly)
              </Link>
            </div>
          )}
        </div>

        {/* GENERAL Heading */}
        {!collapsed && (
          <div className="pt-3 pb-1 px-3 text-[10px] font-bold text-zinc-400 tracking-wider uppercase">
            General
          </div>
        )}

        <div className="space-y-0.5">
          <Link
            href="/company/backup"
            aria-current={pathname === '/company/backup' ? 'page' : undefined}
            className={`flex items-center gap-2.5 px-3 py-2 rounded transition-colors ${
              pathname === '/company/backup'
                ? 'bg-[#ea580c] text-white font-medium'
                : 'text-zinc-200 hover:bg-[#53145a]'
            }`}
          >
            <HardDrive size={15} className="text-emerald-400" />
            {!collapsed && <span>Backup & Restore</span>}
          </Link>
          <Link
            href="/company/settings"
            aria-current={pathname === '/company/settings' ? 'page' : undefined}
            className={`flex items-center gap-2.5 px-3 py-2 rounded transition-colors ${
              pathname === '/company/settings'
                ? 'bg-[#ea580c] text-white font-medium'
                : 'text-zinc-300 hover:bg-[#53145a]'
            }`}
          >
            <Settings size={15} />
            {!collapsed && <span>Settings</span>}
          </Link>
          <Link
            href="/company/users"
            aria-current={pathname === '/company/users' ? 'page' : undefined}
            className={`flex items-center gap-2.5 px-3 py-2 rounded transition-colors ${
              pathname === '/company/users'
                ? 'bg-[#ea580c] text-white font-medium'
                : 'text-zinc-300 hover:bg-[#53145a]'
            }`}
          >
            <Users size={15} />
            {!collapsed && <span>Users</span>}
          </Link>
          <Link
            href="/company/profile"
            aria-current={pathname === '/company/profile' ? 'page' : undefined}
            className={`flex items-center gap-2.5 px-3 py-2 rounded transition-colors ${
              pathname === '/company/profile'
                ? 'bg-[#ea580c] text-white font-medium'
                : 'text-zinc-300 hover:bg-[#53145a]'
            }`}
          >
            <Building2 size={15} />
            {!collapsed && <span>Company Profile</span>}
          </Link>
        </div>
      </nav>
    </aside>
  );
}
