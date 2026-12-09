'use client';

import React, { useState } from 'react';
import {
  Building2,
  Phone,
  Mail,
  MapPin,
  FileText,
  Save,
  CheckCircle,
} from 'lucide-react';

export default function CompanyProfilePage() {
  const [saved, setSaved] = useState(false);
  const [companyName, setCompanyName] = useState('Shri Sharda Traders');
  const [phone, setPhone] = useState('9372722722 / 9270702121');
  const [financialYear, setFinancialYear] = useState('2026 - 27');
  const [address, setAddress] = useState('Near Sharda Vijay Saw Mill, Opposite Agrawal Bhavan, Nandurbar 425412');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');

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
            <Building2 size={20} />
          </div>
          <div>
            <h1 className="text-sm font-bold text-zinc-800">Company Profile</h1>
            <p className="text-xs text-zinc-500">Legal entity information printed on tax invoices and statements</p>
          </div>
        </div>
      </div>

      {saved && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-md text-xs flex items-center gap-2">
          <CheckCircle size={15} />
          <span>Company profile updated successfully!</span>
        </div>
      )}

      {/* Form */}
      <form onSubmit={handleSave} className="bg-white rounded-md border border-zinc-200 shadow-xs p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-zinc-700 font-semibold mb-1">Company / Firm Trade Name</label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full border border-zinc-300 rounded px-3 py-2 font-medium focus:outline-none focus:border-[#420f48]"
            />
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">Contact Phone</label>
            <input
              type="text"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full border border-zinc-300 rounded px-3 py-2 font-medium focus:outline-none focus:border-[#420f48]"
            />
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">GSTIN (Goods & Services Tax ID)</label>
            <input
              type="text"
              required
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              className="w-full border border-zinc-300 rounded px-3 py-2 font-mono uppercase focus:outline-none focus:border-[#420f48]"
            />
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">Permanent Account Number (PAN)</label>
            <input
              type="text"
              required
              value={pan}
              onChange={(e) => setPan(e.target.value)}
              className="w-full border border-zinc-300 rounded px-3 py-2 font-mono uppercase focus:outline-none focus:border-[#420f48]"
            />
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">Active Financial Year</label>
            <input
              type="text"
              required
              value={financialYear}
              onChange={(e) => setFinancialYear(e.target.value)}
              className="w-full border border-zinc-300 rounded px-3 py-2 font-medium focus:outline-none focus:border-[#420f48]"
            />
          </div>

          <div>
            <label className="block text-zinc-700 font-semibold mb-1">Business Nature</label>
            <input
              type="text"
              readOnly
              value="Wholesale & Retail: Plywood, Hardware, Laminates & Fittings"
              className="w-full border border-zinc-200 bg-zinc-50 rounded px-3 py-2 text-zinc-600 cursor-not-allowed"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-zinc-700 font-semibold mb-1">Full Registered Address</label>
            <textarea
              rows={3}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full border border-zinc-300 rounded px-3 py-2 font-medium focus:outline-none focus:border-[#420f48]"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-zinc-100 flex justify-end">
          <button
            type="submit"
            className="px-5 py-2 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Save size={14} />
            <span>Update Profile</span>
          </button>
        </div>
      </form>
    </div>
  );
}
