import React from 'react';
import Link from 'next/link';
import { Info } from 'lucide-react';

export default function AlertBanner() {
  return (
    <div className="bg-[#f59e0b] text-[#78350f] px-4 py-2 text-xs font-medium flex items-center justify-between border-b border-[#d97706]/40 shadow-xs">
      <div className="flex items-center gap-2">
        <div className="w-4 h-4 rounded-full bg-[#78350f] text-[#f59e0b] flex items-center justify-center font-bold text-[10px]">
          i
        </div>
        <span>
          You are running the <strong>Personal Local Edition (SQLite)</strong>. All your data is safely stored on this computer.
        </span>
      </div>
      <Link
        href="/company/backup"
        className="underline font-semibold hover:text-black cursor-pointer text-[11px]"
      >
        Manage Backups & Restore
      </Link>
    </div>
  );
}
