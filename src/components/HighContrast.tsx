'use client';

import { useEffect, useSyncExternalStore } from 'react';

const preferenceKey = 'billing_high_contrast';
const changeEvent = 'erp:high-contrast';
let sessionPreference = false;

function getPreference() {
  try {
    return localStorage.getItem(preferenceKey) === 'true';
  } catch {
    return sessionPreference;
  }
}

function subscribe(onChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === preferenceKey || event.key === null) onChange();
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(changeEvent, onChange);
  };
}

export function useHighContrast() {
  return useSyncExternalStore(subscribe, getPreference, () => false);
}

export function toggleHighContrast() {
  sessionPreference = !getPreference();
  try {
    localStorage.setItem(preferenceKey, String(sessionPreference));
  } catch {
    // Keep the preference for this session if browser storage is unavailable.
  }
  window.dispatchEvent(new Event(changeEvent));
}

export function HighContrastTheme() {
  const enabled = useHighContrast();

  useEffect(() => {
    document.documentElement.toggleAttribute('data-high-contrast', enabled);
  }, [enabled]);

  return null;
}
