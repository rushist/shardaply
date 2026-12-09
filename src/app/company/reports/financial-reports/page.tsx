'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  FileText,
  CreditCard,
  FileSpreadsheet,
  TrendingUp,
  TrendingDown,
  Boxes,
  ShoppingBag,
  DollarSign,
  Heart,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';

interface ReportItem {
  name: string;
  isNew?: boolean;
  hasHeart?: boolean;
  link?: string;
}

interface ReportCategory {
  title: string;
  icon: any;
  items: ReportItem[];
}

export default function FinancialReportsPage() {
  const [favorites, setFavorites] = useState<string[]>([
    'Ledger Report',
    'Cash/Bank Report',
    'Stock Summary Report',
  ]);

  const toggleFavorite = (name: string) => {
    setFavorites((prev) =>
      prev.includes(name) ? prev.filter((i) => i !== name) : [...prev, name]
    );
  };

  const categories: ReportCategory[] = [
    {
      title: 'General Report',
      icon: FileText,
      items: [
        { name: 'Ledger Report', hasHeart: true, link: '/company/reports/ledger' },
        { name: 'Day Book', link: '/company/reports/day-book' },
        { name: 'Broker Report', link: '/company/reports/broker' },
      ],
    },
    {
      title: 'Cash & Bank Report',
      icon: CreditCard,
      items: [
        { name: 'Cash/Bank Report', hasHeart: true, link: '/company/reports/cash-bank' },
        { name: 'Bank Reconciliation Statement', isNew: true, link: '/company/reports/bank-reconciliation' },
        { name: 'Uncleared Transactions', isNew: true, link: '/company/reports/uncleared-transactions' },
      ],
    },
    {
      title: 'Financial Statement',
      icon: FileSpreadsheet,
      items: [
        { name: 'Trial Balance', link: '/company/reports/trial-balance' },
        { name: 'Balance Sheet', link: '/company/reports/balance-sheet' },
        { name: 'Trading and P & L Account', link: '/company/reports/trading-pl' },
        { name: 'Cash Flow', link: '/company/reports/cash-flow' },
        { name: 'Balance Sheet Vertical Report', isNew: true, link: '/company/reports/balance-sheet-vertical' },
      ],
    },
    {
      title: 'Sales Report',
      icon: ShoppingBag,
      items: [
        { name: 'Party Wise Sale Report', link: '/company/reports/sales-party' },
        { name: 'Invoice Wise Sale Report', link: '/company/reports/sales-invoice' },
        { name: 'Bill Wise Profit Report', link: '/company/reports/bill-profit' },
        { name: 'Month Wise Sale Report', isNew: true, link: '/company/reports/sales-monthly' },
        { name: 'Delivery Challan Report', isNew: true, link: '/company/reports/delivery-challans' },
      ],
    },
    {
      title: 'Purchase Report',
      icon: Boxes,
      items: [
        { name: 'Party Wise Purchase Report', link: '/company/reports/purchase-party' },
        { name: 'Invoice Wise Purchase Report', link: '/company/reports/purchase-invoice' },
        { name: 'Purchase Order Report', isNew: true, link: '/company/reports/purchase-orders' },
        { name: 'Month Wise Purchase Report', isNew: true, link: '/company/reports/purchase-monthly' },
        { name: 'Purchase to Sale Report', isNew: true, link: '/company/reports/purchase-to-sale' },
      ],
    },
    {
      title: 'Inventory Report',
      icon: Boxes,
      items: [
        { name: 'Stock Summary Report', hasHeart: true, link: '/company/reports/stock-summary' },
        { name: 'Item Wise Profit Report', link: '/company/reports/item-profit' },
        { name: 'Party Wise Sales / Purchase Report', link: '/company/reports/party-sales-purchase' },
        { name: 'Low Stock Report', link: '/company/reports/low-stock' },
        { name: 'Serial Number Tracking Report', link: '/company/reports/serial-tracking' },
      ],
    },
    {
      title: 'Receivable Report',
      icon: TrendingUp,
      items: [
        { name: 'Customer Summary Report', link: '/company/reports/receivables-summary' },
        { name: 'Ageing Report', link: '/company/reports/receivables-ageing' },
        { name: 'Outstanding Report', link: '/company/reports/receivables-outstanding' },
        { name: 'Ledger Report', hasHeart: true, link: '/company/reports/ledger' },
        { name: 'Customer Master Report', link: '/company/reports/customer-master' },
      ],
    },
    {
      title: 'Payable Report',
      icon: TrendingDown,
      items: [
        { name: 'Ageing Report', link: '/company/reports/payables-ageing' },
        { name: 'Outstanding Report', link: '/company/reports/payables-outstanding' },
        { name: 'Ledger Report', hasHeart: true, link: '/company/reports/ledger' },
        { name: 'Supplier Summary Report', link: '/company/reports/supplier-summary' },
        { name: 'Supplier Master Report', link: '/company/reports/supplier-master' },
      ],
    },
    {
      title: 'Profit Report',
      icon: DollarSign,
      items: [
        { name: 'Bill Wise Profit Report', link: '/company/reports/bill-profit' },
        { name: 'Item Wise Profit Report', link: '/company/reports/item-profit' },
      ],
    },
  ];

  return (
    <div className="p-4 space-y-4">
      {/* Top Header & Tab Pill (Matching Screenshot 5) */}
      <div className="bg-white p-4 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-zinc-800">Financial Reports</h2>
          <div className="flex items-center gap-2 mt-2">
            <span className="px-3 py-1 bg-[#420f48] text-white rounded text-xs font-semibold shadow-xs">
              Financial Report
            </span>
          </div>
        </div>
      </div>

      {/* 9 Report Cards Grid (Exact replica of Screenshot 5) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {categories.map((cat) => {
          const Icon = cat.icon;
          return (
            <div
              key={cat.title}
              className="bg-white rounded-lg border border-purple-200/80 shadow-xs overflow-hidden flex flex-col hover:border-[#420f48] transition-colors"
            >
              {/* Card Header */}
              <div className="flex items-center gap-2.5 px-4 py-2.5 bg-purple-50/50 border-b border-purple-100">
                <div className="p-1 rounded bg-[#420f48] text-white">
                  <Icon size={14} />
                </div>
                <h3 className="font-bold text-xs text-zinc-800">{cat.title}</h3>
              </div>

              {/* Items List */}
              <div className="p-3 space-y-1.5 flex-1">
                {cat.items.map((item, idx) => {
                  const isFav = favorites.includes(item.name);
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-1.5 rounded hover:bg-zinc-50 transition-colors text-xs group"
                    >
                      <div className="flex items-center gap-2 flex-1 truncate">
                        <span className="text-zinc-400 text-[10px]">≡</span>
                        {item.link ? (
                          <Link
                            href={item.link}
                            className="font-medium text-zinc-700 hover:text-[#420f48] truncate flex items-center gap-1"
                          >
                            <span>{item.name}</span>
                          </Link>
                        ) : (
                          <span className="text-zinc-600 truncate">{item.name}</span>
                        )}
                        {item.isNew && (
                          <span className="px-1.5 py-0.2 bg-[#ea580c] text-white text-[9px] rounded font-bold uppercase shrink-0">
                            New
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 pl-2">
                        {item.hasHeart && (
                          <button
                            type="button"
                            onClick={() => toggleFavorite(item.name)}
                            className="text-zinc-400 hover:text-rose-500"
                          >
                            <Heart
                              size={12}
                              className={isFav ? 'fill-rose-500 text-rose-500' : ''}
                            />
                          </button>
                        )}
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 group-hover:scale-125 transition-transform" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
