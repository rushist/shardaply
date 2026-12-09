'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MobileMenu } from './MobileWorkspaceNav';
import { SyncStatus } from './OfflineWorkspace';
import { toggleHighContrast, useHighContrast } from './HighContrast';
import {
  ChevronDown,
  Search,
  Bell,
  User,
  Plus,
  Building2,
  HardDriveDownload,
  X,
  FileText,
  Boxes,
  Users as UsersIcon,
  CheckCircle,
  ExternalLink,
  Shield,
  Settings as SettingsIcon,
  LogOut,
  Eye,
} from 'lucide-react';

interface TopNavbarProps {
  pageTitle?: string;
  onOpenLedgerModal?: () => void;
  onOpenItemModal?: () => void;
}

export default function TopNavbar({ pageTitle, onOpenLedgerModal, onOpenItemModal }: TopNavbarProps) {
  const router = useRouter();
  const highContrast = useHighContrast();

  // State for popovers
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showCompanyMenu, setShowCompanyMenu] = useState(false);
  const [showFyMenu, setShowFyMenu] = useState(false);
  const [selectedFy, setSelectedFy] = useState('2026 - 27');
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ name: string; username: string; role: string } | null>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) setCurrentUser(data.user);
      })
      .catch(() => {});
  }, []);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/login');
      router.refresh();
    } catch (e) {
      router.push('/login');
    }
  };

  // Quick search results
  const searchLinks = [
    { name: 'Sales Invoices Register', url: '/company/sales', type: 'Transactions' },
    { name: 'Create New Sales Invoice', url: '/company/sales/create', type: 'Quick Action' },
    { name: 'Purchase Invoices Register', url: '/company/purchases', type: 'Transactions' },
    { name: 'Item Master (Inventory)', url: '/company/item-master', type: 'Masters' },
    { name: 'Add New Item (Plywood/Hardware)', url: '/company/item-master/create', type: 'Quick Action' },
    { name: 'Ledger Accounts Directory', url: '/company/ledgers', type: 'Masters' },
    { name: 'Account Groups', url: '/company/groups', type: 'Masters' },
    { name: 'Financial Reports Hub', url: '/company/reports/financial-reports', type: 'Reports' },
    { name: 'Trial Balance Statement', url: '/company/reports/trial-balance', type: 'Reports' },
    { name: 'Trading and Profit & Loss', url: '/company/reports/trading-pl', type: 'Reports' },
    { name: 'Balance Sheet Statement', url: '/company/reports/balance-sheet', type: 'Reports' },
    { name: 'Stock Summary Report', url: '/company/reports/stock-summary', type: 'Reports' },
    { name: 'Cash and Bank Balances', url: '/company/reports/cash-bank', type: 'Reports' },
    { name: 'Backup & Disaster Recovery', url: '/company/backup', type: 'System' },
    { name: 'AI Copilot Assistant', url: '/company/ai-agents', type: 'Intelligence' },
  ];

  const filteredLinks = searchQuery
    ? searchLinks.filter(
        (l) =>
          l.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          l.type.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : searchLinks;

  // Close menus on outside click
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowSearchModal((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setShowSearchModal(false);
        setShowCompanyMenu(false);
        setShowFyMenu(false);
        setShowNotifications(false);
        setShowUserMenu(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <header className="min-h-14 bg-white border-b border-zinc-200 px-2 pt-[env(safe-area-inset-top)] xl:px-4 flex items-center justify-between gap-1 shrink-0 shadow-xs z-40 sticky top-0 select-none">
      {/* Left side: Company Selector & Page title */}
      <div className="flex min-w-0 items-center gap-1 xl:gap-4">
        <MobileMenu />
        {/* Company Selector Dropdown */}
        <div className="relative min-w-0">
          <button
            type="button"
            onClick={() => {
              setShowCompanyMenu(!showCompanyMenu);
              setShowFyMenu(false);
              setShowNotifications(false);
              setShowUserMenu(false);
            }}
            className="flex max-w-full min-h-11 xl:min-h-0 items-center gap-1.5 px-1 xl:px-3 py-1.5 xl:border border-zinc-300 rounded-md bg-white hover:border-[#420f48] cursor-pointer text-sm xl:text-xs font-semibold text-zinc-800 transition-colors"
          >
            <Building2 size={14} className="hidden shrink-0 text-[#420f48] xl:block" />
            <span className="truncate max-w-[170px]">Shri Sharda Traders</span>
            <ChevronDown size={13} className="shrink-0 text-zinc-500" />
          </button>

          {showCompanyMenu && (
            <div className="fixed inset-x-3 mt-1.5 xl:absolute xl:inset-x-auto xl:left-0 xl:w-72 bg-white rounded-lg shadow-xl border border-zinc-200 p-3 space-y-2.5 z-50 text-xs animate-in fade-in zoom-in-95">
              <div className="border-b border-zinc-100 pb-2">
                <div className="font-bold text-zinc-900 text-sm">Shri Sharda Traders</div>
                <div className="text-[11px] text-zinc-500">Nandurbar, Maharashtra - 425412</div>
                <div className="text-[11px] text-zinc-500">Plywood & Hardware Wholesale / Retail</div>
              </div>
              <div className="space-y-1">
                <Link
                  href="/company/profile"
                  onClick={() => setShowCompanyMenu(false)}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-zinc-50 text-zinc-700 font-medium"
                >
                  <span>Edit Company Profile</span>
                  <ExternalLink size={12} className="text-zinc-400" />
                </Link>
                <Link
                  href="/company/backup"
                  onClick={() => setShowCompanyMenu(false)}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-zinc-50 text-zinc-700 font-medium"
                >
                  <span>Database Backups</span>
                  <HardDriveDownload size={12} className="text-zinc-400" />
                </Link>
              </div>
            </div>
          )}
        </div>

        {pageTitle && (
          <h1 className="text-base font-bold text-zinc-800 hidden md:block">
            {pageTitle}
          </h1>
        )}
      </div>

      {/* Right side: Search, Year, Quick Action Buttons, Notifications, User */}
      <div className="flex items-center gap-1.5 text-xs py-1 shrink-0">
        <SyncStatus />
        {/* Global Search Bar - Tripled Length (~340px) */}
        <button
          type="button"
          onClick={() => setShowSearchModal(true)}
          aria-label="Search workspace"
          className="flex items-center justify-center xl:justify-between size-11 xl:h-auto xl:w-44 2xl:w-[340px] xl:px-3 xl:py-1.5 xl:border border-zinc-300 rounded-md hover:border-[#420f48] xl:bg-zinc-50/80 text-zinc-600 transition-all cursor-pointer shrink-0 group text-left"
          title="Search anything (Ctrl + K)"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Search size={20} className="text-zinc-600 group-hover:text-[#420f48] shrink-0 transition-colors xl:size-3.5" />
            <span className="hidden xl:inline text-xs text-zinc-500 group-hover:text-zinc-600 truncate">
              Search invoices, items, reports, ledgers...
            </span>
          </div>
          <kbd className="hidden 2xl:inline-flex items-center text-[10px] bg-white border border-zinc-200 group-hover:border-zinc-300 rounded px-1.5 py-0.5 text-zinc-400 font-mono shrink-0 shadow-2xs">
            Ctrl+K
          </kbd>
        </button>

        {/* Financial Year Selector */}
        <div className="relative hidden shrink-0 xl:block">
          <button
            type="button"
            onClick={() => {
              setShowFyMenu(!showFyMenu);
              setShowCompanyMenu(false);
              setShowNotifications(false);
              setShowUserMenu(false);
            }}
            className="flex items-center gap-1 px-2.5 py-1 border border-zinc-300 rounded hover:border-zinc-400 cursor-pointer bg-white text-zinc-700 font-medium transition-colors"
          >
            <span>{selectedFy}</span>
            <ChevronDown size={12} className="text-zinc-500" />
          </button>

          {showFyMenu && (
            <div className="absolute right-0 mt-1.5 w-36 bg-white rounded-md shadow-lg border border-zinc-200 py-1 z-50 text-xs">
              {['2026 - 27', '2025 - 26', '2024 - 25'].map((fy) => (
                <button
                  key={fy}
                  type="button"
                  onClick={() => {
                    setSelectedFy(fy);
                    setShowFyMenu(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 hover:bg-purple-50 flex items-center justify-between ${
                    selectedFy === fy ? 'font-bold text-[#420f48] bg-purple-50/50' : 'text-zinc-700'
                  }`}
                >
                  <span>{fy}</span>
                  {selectedFy === fy && <CheckCircle size={12} className="text-[#420f48]" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Quick Action Pill Buttons: Sale, Purchase, Ledger, Item (Receipt, Payment, Journal removed) */}
        <div className="hidden xl:flex items-center gap-1 shrink-0">
          <Link
            href="/company/sales/create"
            className="px-2.5 py-1 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-medium text-[11px] flex items-center gap-1 shadow-xs cursor-pointer transition-colors whitespace-nowrap shrink-0"
            title="Create Sale Invoice"
          >
            <span>Sale</span>
            <span className="border-l border-white/20 pl-1 ml-0.5 inline-flex items-center">
              <Plus size={12} />
            </span>
          </Link>
          <Link
            href="/company/purchases"
            className="px-2.5 py-1 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-medium text-[11px] flex items-center gap-1 shadow-xs cursor-pointer transition-colors whitespace-nowrap shrink-0"
            title="Create Purchase"
          >
            <span>Purchase</span>
            <span className="border-l border-white/20 pl-1 ml-0.5 inline-flex items-center">
              <Plus size={12} />
            </span>
          </Link>
          <Link
            href="/company/ledgers"
            className="px-2.5 py-1 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-medium text-[11px] flex items-center gap-1 shadow-xs cursor-pointer transition-colors whitespace-nowrap shrink-0"
            title="Ledgers Directory"
          >
            <span>Ledger</span>
            <span className="border-l border-white/20 pl-1 ml-0.5 inline-flex items-center">
              <Plus size={12} />
            </span>
          </Link>
          <Link
            href="/company/item-master/create"
            className="px-2.5 py-1 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-medium text-[11px] flex items-center gap-1 shadow-xs cursor-pointer transition-colors whitespace-nowrap shrink-0"
            title="Add New Item"
          >
            <span>Item</span>
            <span className="border-l border-white/20 pl-1 ml-0.5 inline-flex items-center">
              <Plus size={12} />
            </span>
          </Link>
        </div>

        {/* Backup button shortcut */}
        <Link
          href="/company/backup"
          title="Backup & Restore Database"
          className="hidden xl:flex p-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded items-center gap-1 font-medium text-[11px] shadow-xs cursor-pointer"
        >
          <HardDriveDownload size={13} />
        </Link>

        {/* Notification Bell Dropdown */}
        <div className="relative hidden xl:block">
          <button
            type="button"
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowCompanyMenu(false);
              setShowFyMenu(false);
              setShowUserMenu(false);
            }}
            className="p-1.5 bg-[#420f48] text-white rounded hover:bg-[#52135a] relative cursor-pointer"
            title="Notifications"
          >
            <Bell size={13} />
            <span className="w-1.5 h-1.5 bg-amber-400 rounded-full absolute top-1 right-1"></span>
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-1.5 w-80 bg-white rounded-lg shadow-xl border border-zinc-200 p-3 z-50 text-xs space-y-2 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
                <span className="font-bold text-zinc-900">Notifications & Alerts</span>
                <span className="text-[10px] bg-purple-100 text-[#420f48] px-1.5 py-0.2 rounded font-semibold">
                  3 New
                </span>
              </div>
              <div className="space-y-2 divide-y divide-zinc-50">
                <Link
                  href="/company/reports/low-stock"
                  onClick={() => setShowNotifications(false)}
                  className="block pt-1 hover:text-[#420f48]"
                >
                  <div className="font-semibold text-zinc-800 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                    Low Stock Thresholds
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Verify items reaching reorder limits in stock summary.
                  </div>
                </Link>
                <Link
                  href="/company/reports/receivables-ageing"
                  onClick={() => setShowNotifications(false)}
                  className="block pt-2 hover:text-[#420f48]"
                >
                  <div className="font-semibold text-zinc-800 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                    Customer Outstanding Dues
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Check receivables aging report for overdue customer invoices.
                  </div>
                </Link>
                <Link
                  href="/company/backup"
                  onClick={() => setShowNotifications(false)}
                  className="block pt-2 hover:text-[#420f48]"
                >
                  <div className="font-semibold text-zinc-800 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    Local Database Backup
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Take a 1-click snapshot of your SQLite database before close of day.
                  </div>
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* User Pill Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowUserMenu(!showUserMenu);
              setShowCompanyMenu(false);
              setShowFyMenu(false);
              setShowNotifications(false);
            }}
            aria-label="Account menu"
            className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 bg-purple-50 text-[#420f48] xl:bg-[#ea580c] xl:text-white xl:hover:bg-[#c2410c] xl:min-h-0 xl:min-w-0 px-2.5 py-1 rounded-lg xl:rounded cursor-pointer font-medium text-[11px] transition-colors"
          >
            <User size={19} className="xl:size-3" />
            <span className="hidden xl:inline">+91 9184013596</span>
            <ChevronDown size={11} className="hidden xl:block" />
          </button>

          {showUserMenu && (
            <div className="absolute right-0 mt-1.5 w-52 bg-white rounded-lg shadow-xl border border-zinc-200 py-1.5 z-50 text-xs divide-y divide-zinc-100">
              <div className="px-3 py-2">
                <div className="font-bold text-zinc-900 truncate">{currentUser?.name || 'Administrator'}</div>
                <div className="text-[10px] text-zinc-500 font-mono truncate">
                  @{currentUser?.username || 'admin'} • {currentUser?.role || 'Super Admin'}
                </div>
              </div>
              <div className="py-1">
                <Link
                  href="/company/profile"
                  onClick={() => setShowUserMenu(false)}
                  className="flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-50 text-zinc-700"
                >
                  <Building2 size={13} className="text-zinc-400" />
                  <span>Company Profile</span>
                </Link>
                <Link
                  href="/company/settings"
                  onClick={() => setShowUserMenu(false)}
                  className="flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-50 text-zinc-700"
                >
                  <SettingsIcon size={13} className="text-zinc-400" />
                  <span>Settings</span>
                </Link>
                <Link
                  href="/company/users"
                  onClick={() => setShowUserMenu(false)}
                  className="flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-50 text-zinc-700"
                >
                  <UsersIcon size={13} className="text-zinc-400" />
                  <span>Users & Access</span>
                </Link>
              </div>
              <div className="py-1">
                <button
                  type="button"
                  onClick={toggleHighContrast}
                  aria-pressed={highContrast}
                  className="flex min-h-10 w-full items-center gap-2 px-3 py-1.5 text-left text-zinc-700 hover:bg-zinc-50"
                >
                  <Eye size={13} aria-hidden="true" />
                  <span className="flex-1">High Contrast</span>
                  <span aria-hidden="true" className="font-semibold">{highContrast ? 'On' : 'Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-rose-50 text-rose-700 font-semibold cursor-pointer text-left"
                >
                  <LogOut size={13} className="text-rose-500" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Logo Avatar Shortcut */}
        <Link
          href="/company/profile"
          title="Company Profile"
          className="hidden xl:flex w-8 h-8 rounded border border-purple-200 bg-purple-50 items-center justify-center p-0.5 hover:scale-105 transition-transform"
        >
          <div className="w-full h-full bg-[#420f48] rounded flex items-center justify-center text-white font-extrabold text-[10px]">
            SS
          </div>
        </Link>
      </div>

      {/* Global Quick Search Modal (Ctrl + K) */}
      {showSearchModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[max(4rem,env(safe-area-inset-top))] sm:pt-20">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 border border-zinc-200">
            <div className="p-3 border-b border-zinc-200 flex items-center gap-2 bg-zinc-50">
              <Search size={16} className="text-zinc-400" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoices, reports, items, ledgers, settings..."
                className="w-full bg-transparent text-base xl:text-xs focus:outline-none font-medium text-zinc-800"
              />
              <button
                type="button"
                onClick={() => setShowSearchModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-600 rounded"
              >
                <X size={15} />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto p-2 divide-y divide-zinc-50 text-xs">
              {filteredLinks.length === 0 ? (
                <div className="p-6 text-center text-zinc-400">No matching routes or documents found.</div>
              ) : (
                filteredLinks.map((item, idx) => (
                  <Link
                    key={idx}
                    href={item.url}
                    onClick={() => setShowSearchModal(false)}
                    className="flex items-center justify-between p-2 rounded hover:bg-purple-50 group transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <FileText size={13} className="text-zinc-400 group-hover:text-[#420f48]" />
                      <span className="font-medium text-zinc-800 group-hover:text-[#420f48]">
                        {item.name}
                      </span>
                    </div>
                    <span className="text-[10px] px-1.5 py-0.5 bg-zinc-100 group-hover:bg-purple-100 text-zinc-500 group-hover:text-[#420f48] rounded">
                      {item.type}
                    </span>
                  </Link>
                ))
              )}
            </div>

            <div className="p-2.5 bg-zinc-50 border-t border-zinc-100 text-[11px] text-zinc-400 flex items-center justify-between">
              <span>Press ESC to close</span>
              <span>Jump to anywhere in ERP</span>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
