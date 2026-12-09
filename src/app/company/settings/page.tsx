'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Settings,
  Sliders,
  Database,
  Building2,
  Save,
  CheckCircle,
} from 'lucide-react';

export default function SettingsPage() {
  const [saved, setSaved] = useState(false);
  const [currency, setCurrency] = useState('INR (₹)');
  const [autoBarcode, setAutoBarcode] = useState(true);
  const [roundOffStrategy, setRoundOffStrategy] = useState('Nearest Rupee');
  const [defaultTaxRate, setDefaultTaxRate] = useState('18%');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="p-4 max-w-4xl mx-auto space-y-4">
      {/* Header */}
      <div className="bg-white p-4 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-[#420f48] text-white">
            <Settings size={20} />
          </div>
          <div>
            <h1 className="text-sm font-bold text-zinc-800">System & ERP Settings</h1>
            <p className="text-xs text-zinc-500">Configure business defaults, tax rules, and dimensions</p>
          </div>
        </div>

        <Link
          href="/company/item-master/create"
          className="text-xs font-semibold text-[#420f48] hover:underline"
        >
          Configure Item Dimensions →
        </Link>
      </div>

      {saved && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-md text-xs flex items-center gap-2">
          <CheckCircle size={15} />
          <span>Settings saved successfully!</span>
        </div>
      )}

      {/* Form */}
      <Link href="/company/offline" className="block rounded-md border border-zinc-200 bg-white p-4 text-sm font-semibold text-[#420f48]">Offline storage & automatic sync →</Link>
      <form onSubmit={handleSave} className="bg-white rounded-md border border-zinc-200 shadow-xs p-5 space-y-5 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-zinc-700 font-semibold mb-1">Base Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full border border-zinc-300 rounded px-3 py-2 bg-white focus:outline-none focus:border-[#420f48]"
            >
              <option value="INR (₹)">INR (₹) - Indian Rupee</option>
              <option value="USD ($)">USD ($) - US Dollar</option>
            </select>
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">Default GST Rate for Plywood/Hardware</label>
            <select
              value={defaultTaxRate}
              onChange={(e) => setDefaultTaxRate(e.target.value)}
              className="w-full border border-zinc-300 rounded px-3 py-2 bg-white focus:outline-none focus:border-[#420f48]"
            >
              <option value="18%">18% (9% CGST + 9% SGST)</option>
              <option value="28%">28% (14% CGST + 14% SGST)</option>
              <option value="12%">12% (6% CGST + 6% SGST)</option>
              <option value="5%">5% (2.5% CGST + 2.5% SGST)</option>
            </select>
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">Sales Invoice Round Off</label>
            <select
              value={roundOffStrategy}
              onChange={(e) => setRoundOffStrategy(e.target.value)}
              className="w-full border border-zinc-300 rounded px-3 py-2 bg-white focus:outline-none focus:border-[#420f48]"
            >
              <option value="Nearest Rupee">Nearest Rupee (Standard)</option>
              <option value="Always Down">Always Round Down</option>
              <option value="Always Up">Always Round Up</option>
              <option value="None">None (Keep exact paise)</option>
            </select>
          </div>

          <div className="flex items-center justify-between p-3 bg-zinc-50 border border-zinc-200 rounded">
            <div>
              <span className="font-semibold text-zinc-800">Auto-generate Barcodes</span>
              <p className="text-[11px] text-zinc-500">Automatically assign barcode on new item creation</p>
            </div>
            <input
              type="checkbox"
              checked={autoBarcode}
              onChange={(e) => setAutoBarcode(e.target.checked)}
              className="w-4 h-4 text-[#420f48] rounded"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-zinc-100 flex items-center justify-between">
          <Link
            href="/company/backup"
            className="flex items-center gap-1.5 text-zinc-600 hover:text-[#420f48] font-medium"
          >
            <Database size={14} />
            <span>Manage Local Database Backups</span>
          </Link>

          <button
            type="submit"
            className="px-5 py-2 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Save size={14} />
            <span>Save Preferences</span>
          </button>
        </div>
      </form>
    </div>
  );
}
