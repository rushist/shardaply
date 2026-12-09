'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { twMerge } from 'tailwind-merge';
import { normalizeCatalogItemName, searchCatalogItems } from '@/lib/catalogItem';

type CommitReason = 'enter' | 'click' | 'tab' | 'blur';
type MenuPosition = { left: number; top: number; width: number; maxHeight: number; above: boolean };

export default function CatalogItemInput<T extends { id: string; name: string }>({
  id, label, value, selectedId, catalog, readOnly, catalogOnly, required, inputClassName, grid,
  nextFocusId, onChange, onCommit, onFocus, onBlur,
}: {
  id: string;
  label: string;
  value: string;
  selectedId?: string;
  catalog: T[];
  readOnly?: boolean;
  catalogOnly?: boolean;
  required?: boolean;
  inputClassName?: string;
  grid?: { row: number; column: string };
  nextFocusId?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  onChange?: (value: string) => void;
  onCommit: (item?: T, reason?: CommitReason, text?: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const committed = useRef(false);
  const [open, setOpen] = useState(false);
  const [typedValue, setTypedValue] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const inputValue = typedValue ?? value;
  const query = normalizeCatalogItemName(inputValue);
  const matches = useMemo(() => searchCatalogItems(catalog, inputValue), [catalog, inputValue]);
  const activeIndex = Math.max(0, Math.min(highlight, matches.length - 1));
  const expanded = !readOnly && open;
  const listId = `catalog-matches-${id}`;
  const canUseName = !catalogOnly && Boolean(inputValue.trim()) && matches.length === 0;

  useLayoutEffect(() => {
    if (!expanded) return;
    const placeMenu = () => {
      const input = inputRef.current;
      if (!input) return;
      const rect = input.getBoundingClientRect();
      const viewport = window.visualViewport;
      const viewLeft = viewport?.offsetLeft ?? 0;
      const viewTop = viewport?.offsetTop ?? 0;
      const viewWidth = viewport?.width ?? window.innerWidth;
      const viewHeight = viewport?.height ?? window.innerHeight;
      const below = viewTop + viewHeight - rect.bottom - 8;
      const aboveSpace = rect.top - viewTop - 8;
      const above = below < 180 && aboveSpace > below;
      const width = Math.min(Math.max(rect.width, 240), viewWidth - 16);
      const next = {
        left: Math.max(viewLeft + 8, Math.min(rect.left, viewLeft + viewWidth - width - 8)),
        top: above ? rect.top - 4 : rect.bottom + 4,
        width,
        maxHeight: Math.max(40, Math.min(280, above ? aboveSpace : below)),
        above,
      };
      setPosition(previous => previous && Object.keys(next).every(key => previous[key as keyof MenuPosition] === next[key as keyof MenuPosition]) ? previous : next);
    };
    placeMenu();
    window.addEventListener('resize', placeMenu);
    window.addEventListener('scroll', placeMenu, true);
    window.visualViewport?.addEventListener('resize', placeMenu);
    window.visualViewport?.addEventListener('scroll', placeMenu);
    return () => {
      window.removeEventListener('resize', placeMenu);
      window.removeEventListener('scroll', placeMenu, true);
      window.visualViewport?.removeEventListener('resize', placeMenu);
      window.visualViewport?.removeEventListener('scroll', placeMenu);
    };
  }, [expanded]);

  useEffect(() => {
    if (expanded && matches.length) document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [expanded, activeIndex, listId, matches]);

  const commit = (item: T | undefined, reason: CommitReason) => {
    committed.current = true;
    setOpen(false);
    setTypedValue(null);
    onCommit(item, reason, item?.name ?? inputValue.trim());
    if (nextFocusId && (reason === 'enter' || reason === 'click')) {
      requestAnimationFrame(() => {
        const target = document.getElementById(nextFocusId);
        target?.focus();
        if (target instanceof HTMLInputElement) target.select();
      });
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (readOnly || event.nativeEvent.isComposing) return;
    if (event.ctrlKey || event.metaKey) {
      // Text editing shortcuts belong to this field, rather than document actions.
      if (['a', 'c', 'v', 'x', 'z', 'y'].includes(event.key.toLowerCase())) event.stopPropagation();
      return;
    }
    if (event.altKey) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (matches.length) commit(matches[activeIndex], 'enter');
      else if (!catalogOnly && inputValue.trim()) commit(undefined, 'enter');
      else setOpen(true);
    } else if (event.key === 'Tab' && !event.shiftKey) {
      if (expanded && matches.length && typedValue !== null) commit(matches[activeIndex], 'tab');
      else if (canUseName && typedValue !== null) commit(undefined, 'tab');
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!matches.length) return;
      event.preventDefault();
      event.stopPropagation();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      setHighlight(expanded ? (activeIndex + direction + matches.length) % matches.length : direction === 1 ? 0 : matches.length - 1);
      setOpen(true);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div className="relative min-w-0">
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && matches.length ? `${listId}-${activeIndex}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={catalogOnly ? 'Search items' : 'Search or type item...'}
        value={inputValue}
        readOnly={readOnly}
        required={required}
        data-grid-cell={grid ? true : undefined}
        data-grid-row={grid?.row}
        data-grid-col={grid?.column}
        onChange={(event) => {
          committed.current = false;
          setTypedValue(event.target.value);
          setOpen(true);
          setHighlight(0);
          onChange?.(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        onFocus={(event) => {
          onFocus?.();
          if (readOnly) return;
          committed.current = false;
          event.currentTarget.select();
          setOpen(true);
          const selectedIndex = matches.findIndex(item => item.id === selectedId);
          setHighlight(selectedIndex >= 0 ? selectedIndex : 0);
        }}
        onBlur={() => {
          if (!catalogOnly && typedValue !== null && !committed.current) {
            const exact = catalog.find(item => item.id === selectedId && normalizeCatalogItemName(item.name) === query) ??
              catalog.find(item => normalizeCatalogItemName(item.name) === query);
            commit(exact, 'blur');
          }
          setOpen(false);
          setTypedValue(null);
          onBlur?.();
        }}
        className={twMerge('w-full min-w-0 rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium focus:border-[#420f48] focus:outline-none', inputClassName)}
      />
      {/* Keep results outside scrollable tables and form dialogs. */}
      {expanded && createPortal(
        <ul
          id={listId}
          role="listbox"
          aria-label="Matching items"
          style={{ position: 'fixed', zIndex: 1000, left: position?.left, top: position?.top, width: position?.width,
            maxHeight: position?.maxHeight, visibility: position ? 'visible' : 'hidden', transform: position?.above ? 'translateY(-100%)' : undefined }}
          className="overflow-y-auto overscroll-contain rounded-md border border-zinc-300 bg-white p-1 text-xs shadow-lg"
        >
          {matches.map((item, index) => (
            <li
              key={item.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              onPointerDown={event => event.preventDefault()}
              onClick={() => commit(item, 'click')}
              className={`cursor-pointer rounded px-3 py-2.5 ${index === activeIndex ? 'bg-purple-100 text-[#420f48]' : 'text-zinc-800 hover:bg-purple-50'}`}
            >
              {item.name}
            </li>
          ))}
          {!matches.length && (
            <li role="presentation" className="p-2">
              {canUseName ? (
                <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => commit(undefined, 'click')} className="w-full rounded px-1 py-1 text-left font-semibold text-[#420f48]">
                  Use “{inputValue.trim()}”
                </button>
              ) : <span role="status">{query ? 'No matching items' : 'No items available'}</span>}
            </li>
          )}
          {matches.length === 50 && <li role="presentation" className="border-t border-zinc-100 px-3 py-2 text-[11px] text-zinc-500">Keep typing to narrow the results.</li>}
        </ul>, document.body
      )}
    </div>
  );
}
