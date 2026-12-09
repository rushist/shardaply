'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, LayoutDashboard, Menu, Plus, Receipt, X } from 'lucide-react';
import Sidebar from './Sidebar';

export function MobileMenu() {
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <div className="shrink-0 xl:hidden">
      <button type="button" aria-label="Open navigation" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}
        className="grid size-11 place-items-center rounded-lg text-[#420f48] hover:bg-purple-50">
        <Menu size={22} />
      </button>
      <dialog ref={dialog} aria-labelledby="workspace-menu-title"
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(85vw,20rem)] max-w-none overflow-hidden bg-[#420f48] text-white backdrop:bg-black/50 xl:hidden print:hidden">
        <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <div className="flex shrink-0 items-center justify-between px-4 pt-1">
            <h2 id="workspace-menu-title" className="text-sm font-semibold">Navigation</h2>
            <button type="button" aria-label="Close navigation" onClick={() => dialog.current?.close()} className="grid size-11 place-items-center rounded-lg hover:bg-white/10">
              <X size={21} />
            </button>
          </div>
          <div className="min-h-0 flex-1"><Sidebar onClose={() => dialog.current?.close()} /></div>
        </div>
      </dialog>
    </div>
  );
}

const destinations = [
  { href: '/company/dashboard', label: 'Home', icon: LayoutDashboard },
  { href: '/company/sales', label: 'Sales', icon: Receipt },
  { href: '/company/sales/create', label: 'New sale', icon: Plus },
  { href: '/company/ledgers', label: 'Ledgers', icon: BookOpen },
];

export function MobileQuickNav() {
  const pathname = usePathname();
  if (pathname.endsWith('/create')) return null;

  return (
    <nav aria-label="Quick navigation" className="grid shrink-0 grid-cols-4 border-t border-zinc-200 bg-white px-1 pb-[env(safe-area-inset-bottom)] xl:hidden print:hidden">
      {destinations.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-1 text-xs font-semibold ${
            pathname === href ? 'bg-purple-50 text-[#420f48]' : 'text-zinc-600 hover:bg-zinc-50'
          }`}>
          <Icon size={19} aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
