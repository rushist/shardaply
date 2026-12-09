'use client';

import { useSyncExternalStore } from 'react';

let version = 0;
const subscribers = new Set<() => void>();
function updated() { version++; for (const subscriber of subscribers) subscriber(); }
function subscribe(subscriber: () => void) {
  subscribers.add(subscriber);
  if (subscribers.size === 1) window.addEventListener('erp:sync-updated', updated);
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) window.removeEventListener('erp:sync-updated', updated);
  };
}
/** Refresh data lists after an actual sync change, preserving local filters and form state. */
export function useSyncRefresh() { return useSyncExternalStore(subscribe, () => version, () => 0); }
