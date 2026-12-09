'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';

export function useMobileItemRow(items: { id: string; itemName: string }[], lockedId?: string | null) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [moreId, setMoreId] = useState<string | null>(null);
  const openId = lockedId ?? items.find((item) => item.id === activeId)?.id ??
    items.find((item) => !item.itemName.trim())?.id;

  function open(id: string, showMore = false) {
    setActiveId(id);
    setMoreId(showMore ? id : null);
  }

  return {
    open,
    state: (item: { id: string; itemName: string }) =>
      openId === item.id ? 'open' : item.itemName.trim() ? 'closed' : 'unused',
    showMore: (id: string) => moreId === id,
    toggleMore: (id: string) => setMoreId((current) => current === id ? null : id),
  };
}

export function MobileItemSummary({ columns, name, detail, total, onClick, disabled }: {
  columns: number;
  name: string;
  detail: string;
  total?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <td colSpan={columns} className="mobile-item-summary">
      <button
        type="button"
        onClick={(event) => {
          const row = event.currentTarget.closest('tr');
          onClick();
          requestAnimationFrame(() => row?.focus());
        }}
        disabled={disabled}
        aria-expanded={false}
        className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left disabled:opacity-50"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{name}</span>
          {total && <span className="block text-xs tabular-nums text-zinc-600">{detail}</span>}
        </span>
        <span className="text-right text-xs font-semibold tabular-nums">{total || detail}</span>
        <ChevronRight size={15} className="shrink-0 text-zinc-500" aria-hidden="true" />
      </button>
    </td>
  );
}

export function MobileItemActions({ columns, more, onMore, onNext, disabled, canAdvance }: {
  columns: number;
  more: boolean;
  onMore: () => void;
  onNext: () => void;
  disabled?: boolean;
  canAdvance: boolean;
}) {
  return (
    <td colSpan={columns} className="mobile-item-actions">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={more}
          onClick={onMore}
          className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-semibold text-zinc-700"
        >
          {more ? 'Fewer options' : 'More'}
          <ChevronDown size={13} className={more ? 'rotate-180' : ''} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={disabled || !canAdvance}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-[#420f48] px-3 text-xs font-semibold text-white disabled:opacity-50"
        >
          <Plus size={14} aria-hidden="true" />
          Add &amp; Next
        </button>
      </div>
    </td>
  );
}
