'use client';

import React, { useState } from 'react';
import {
  HardDriveDownload,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  FileCheck,
  RefreshCw,
  ShieldCheck,
  Database,
  Cloud,
} from 'lucide-react';

export default function BackupPage() {
  const [downloading, setDownloading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
    counts?: Record<string, number>;
  } | null>(null);

  // Handle Export / Download
  const handleDownloadBackup = async () => {
    try {
      setDownloading(true);
      setStatusMessage(null);
      const res = await fetch('/api/backup?format=json');
      if (!res.ok) throw new Error('Failed to generate backup');

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `erp_plywood_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      setStatusMessage({
        type: 'success',
        text: 'Backup file successfully downloaded! Keep this safe. You can restore from it at any time.',
      });
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message });
    } finally {
      setDownloading(false);
    }
  };

  // Handle Create Local Snapshot
  const handleCreateSnapshot = async () => {
    try {
      setDownloading(true);
      const res = await fetch('/api/backup?format=snapshot');
      const data = await res.json();
      if (data.success) {
        setStatusMessage({
          type: 'success',
          text: `Local database snapshot created: ${data.filename} in the project 'backups/' directory!`,
        });
      } else {
        throw new Error(data.error);
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message });
    } finally {
      setDownloading(false);
    }
  };

  // Handle File Import & Restore
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const confirmRestore = confirm(
      'Are you sure you want to restore the database from this backup file? Existing data will be replaced with the contents of this backup.'
    );
    if (!confirmRestore) {
      e.target.value = '';
      return;
    }

    try {
      setRestoring(true);
      setStatusMessage({ type: 'info', text: 'Reading backup file and restoring database...' });

      const text = await file.text();
      const backupData = JSON.parse(text);

      const res = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(backupData),
      });

      const result = await res.json();
      if (!res.ok || !result.success) {
        throw new Error(result.error || 'Failed to restore backup');
      }

      setStatusMessage({
        type: 'success',
        text: 'Database successfully restored! All records, masters, and ledgers have been restored to their exact state.',
        counts: result.counts,
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: `Restore failed: ${err.message}. Please verify the file is a valid JSON backup.`,
      });
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  };

  return (
    <div className="p-5 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-white p-5 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-[#420f48] flex items-center gap-2">
            <Database size={20} />
            <span>Database Backup, Disaster Recovery & Cloud Migration</span>
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            Safeguard your Plywood & Hardware ERP data against corruption, hardware failure, or migrate to the cloud.
          </p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-xs font-semibold">
          <ShieldCheck size={16} />
          <span>Integrity Guard Active</span>
        </div>
      </div>

      {/* Status Notifications */}
      {statusMessage && (
        <div
          className={`p-4 rounded-md border text-xs flex items-start gap-3 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : statusMessage.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-blue-50 border-blue-200 text-blue-800'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
          ) : statusMessage.type === 'error' ? (
            <AlertTriangle size={18} className="shrink-0 text-rose-600" />
          ) : (
            <RefreshCw size={18} className="shrink-0 animate-spin text-blue-600" />
          )}
          <div className="space-y-1">
            <p className="font-semibold">{statusMessage.text}</p>
            {statusMessage.counts && (
              <div className="grid grid-cols-3 gap-2 mt-2 pt-2 border-t border-emerald-200/60 font-mono text-[11px]">
                <span>Companies: {statusMessage.counts.company}</span>
                <span>GST Units: {statusMessage.counts.units}</span>
                <span>Account Groups: {statusMessage.counts.accountGroups}</span>
                <span>Ledgers: {statusMessage.counts.ledgers}</span>
                <span>Item Groups: {statusMessage.counts.itemGroups}</span>
                <span>Items: {statusMessage.counts.items}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Grid: Backup on Left, Restore on Right */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Card 1: Export / Backup */}
        <div className="bg-white p-6 rounded-md border border-zinc-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b pb-3">
            <div className="p-2 bg-purple-50 text-[#420f48] rounded">
              <HardDriveDownload size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-zinc-800">1. Download Database Backup</h3>
              <p className="text-[11px] text-zinc-500">
                Exports all tables, ledgers, items, and settings into a single file.
              </p>
            </div>
          </div>

          <p className="text-xs text-zinc-600 leading-relaxed">
            Downloads a timestamped, portable backup snapshot. Store this on your Google Drive, pen drive, or local storage. If anything ever happens to this computer, you can re-import it anytime.
          </p>

          <div className="space-y-2 pt-2">
            <button
              onClick={handleDownloadBackup}
              disabled={downloading}
              className="w-full py-2.5 px-4 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold text-xs shadow-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {downloading ? <RefreshCw size={14} className="animate-spin" /> : <HardDriveDownload size={14} />}
              <span>Download Full JSON Backup</span>
            </button>

            <button
              onClick={handleCreateSnapshot}
              disabled={downloading}
              className="w-full py-2 px-4 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded font-medium text-xs border border-zinc-300 flex items-center justify-center gap-2"
            >
              <Database size={13} />
              <span>Save Snapshot into backups/ Folder</span>
            </button>
          </div>
        </div>

        {/* Card 2: Import / Disaster Recovery */}
        <div className="bg-white p-6 rounded-md border border-zinc-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b pb-3">
            <div className="p-2 bg-emerald-50 text-emerald-700 rounded">
              <UploadCloud size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-zinc-800">2. Restore From Backup</h3>
              <p className="text-[11px] text-zinc-500">
                Recover from data corruption or import existing records.
              </p>
            </div>
          </div>

          <p className="text-xs text-zinc-600 leading-relaxed">
            Upload any previously saved backup JSON file. The system automatically creates a safety snapshot of your current database first, then restores all data exactly as it was.
          </p>

          <div className="pt-2">
            <label className="border-2 border-dashed border-purple-200 hover:border-[#420f48] rounded-lg p-5 flex flex-col items-center justify-center cursor-pointer bg-purple-50/20 hover:bg-purple-50/40 transition-colors">
              <UploadCloud size={30} className="text-[#420f48] mb-2" />
              <span className="text-xs font-semibold text-zinc-700">
                {restoring ? 'Restoring Database...' : 'Click to Upload Backup JSON'}
              </span>
              <span className="text-[10px] text-zinc-400 mt-0.5">
                .json files generated by the ERP
              </span>
              <input
                type="file"
                accept=".json"
                onChange={handleFileUpload}
                disabled={restoring}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Cloud Migration Roadmap Card */}
      <div className="bg-white p-6 rounded-md border border-zinc-200 shadow-xs space-y-3">
        <div className="flex items-center gap-2 border-b pb-2">
          <Cloud size={18} className="text-sky-600" />
          <h3 className="font-bold text-sm text-zinc-800">Ready to Move to the Cloud Later?</h3>
        </div>
        <p className="text-xs text-zinc-600 leading-relaxed">
          Because this ERP is built with <strong>Prisma ORM</strong>, moving from this local SQLite database to <strong>PostgreSQL on Supabase, Neon, or AWS</strong> requires:
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
          <div className="p-3 bg-zinc-50 rounded border border-zinc-200">
            <span className="font-bold text-[#420f48] block mb-1">Step 1</span>
            <p className="text-zinc-600">Create a free database on Supabase or Neon.</p>
          </div>
          <div className="p-3 bg-zinc-50 rounded border border-zinc-200">
            <span className="font-bold text-[#420f48] block mb-1">Step 2</span>
            <p className="text-zinc-600">Paste your cloud connection string into `.env`.</p>
          </div>
          <div className="p-3 bg-zinc-50 rounded border border-zinc-200">
            <span className="font-bold text-[#420f48] block mb-1">Step 3</span>
            <p className="text-zinc-600">Import your local backup JSON file via this page. Done!</p>
          </div>
        </div>
      </div>
    </div>
  );
}
