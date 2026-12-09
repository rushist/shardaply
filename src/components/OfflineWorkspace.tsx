'use client';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { offlineFetch } from '@/lib/offline';
import { getOfflineStatus, listOfflineConflicts, offlineTransaction, resolveOfflineConflict } from '@/lib/offline/database';
import { prepareDevice, prepareWorkspace, syncJson, syncDevice, workspaceReady, type LaptopStatus } from '@/lib/deviceSync';
import { isBusinessMutation } from '@/lib/pwaRoutes';
import type { DeviceRole, SyncTable } from '@/lib/sync/protocol';

type DeviceStatus = Awaited<ReturnType<typeof getOfflineStatus>>;
type Conflicts = Awaited<ReturnType<typeof listOfflineConflicts>>;
type WorkspaceContext = {
  device: DeviceStatus | null; laptop: LaptopStatus | null; cloudMode: boolean; online: boolean;
  syncing: boolean; progress: string; error: string; cached: boolean; workerAvailable: boolean;
  conflicts: Conflicts; sync: () => Promise<void>; prepare: (role?: DeviceRole) => Promise<void>;
  resolve: (table: SyncTable, id: string, local: boolean) => Promise<void>; exportLocal: () => Promise<void>;
};
const Context = createContext<WorkspaceContext | null>(null);
export function useOfflineWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error('OfflineWorkspace must wrap this page.');
  return context;
}

export function OfflineWorkspace({ children, cloudMode = false }: { children: React.ReactNode; cloudMode?: boolean }) {
  const [ready, setReady] = useState(false);
  const [device, setDevice] = useState<DeviceStatus | null>(null);
  const [laptop, setLaptop] = useState<LaptopStatus | null>(null);
  const [conflicts, setConflicts] = useState<Conflicts>([]);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [cached, setCached] = useState(false);
  const [workerAvailable, setWorkerAvailable] = useState(false);
  const network = useRef<typeof fetch | null>(null);
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const preparing = useRef(false);
  const observedCursor = useRef<number | null>(null);
  const observe = useCallback((cursor: number) => {
    if (observedCursor.current !== null && cursor > observedCursor.current) window.dispatchEvent(new Event('erp:sync-updated'));
    observedCursor.current = cursor;
  }, []);
  const refresh = useCallback(async () => {
    const local = await getOfflineStatus(); setDevice(local); setConflicts(await listOfflineConflicts());
    if (!local.role && !cloudMode && network.current && navigator.onLine) {
      const current = await syncJson<LaptopStatus>(network.current, '/api/local-sync'); setLaptop(current); observe(current.cursor);
    } else if (local.role) observe(local.cursor || 0);
    return local;
  }, [cloudMode, observe]);
  const sync = useCallback(async () => {
    if (running.current) return running.current;
    if (!network.current || !navigator.onLine || preparing.current) return;
    const work = async () => {
      setSyncing(true);
      try {
        const local = await getOfflineStatus();
        if (local.role && local.ready) await syncDevice(network.current!);
        else if (!cloudMode) {
          const status = await syncJson<LaptopStatus>(network.current!, '/api/local-sync'); setLaptop(status);
          if (status.configured) {
            const after = await syncJson<LaptopStatus>(network.current!, '/api/local-sync', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'sync' }),
            });
            setLaptop(after);
            if (after.error) throw new Error(after.error);
          }
        }
        setError('');
      } catch (failure) { setError(failure instanceof Error ? failure.message : 'Sync could not finish. Your edits remain saved locally.'); }
      finally { await refresh().catch(() => {}); setSyncing(false); }
    };
    running.current = (async () => {
      if (navigator.locks) await navigator.locks.request('erp-sync', { ifAvailable: true }, async lock => { if (lock) await work(); });
      else await work();
    })().finally(() => { running.current = null; });
    return running.current;
  }, [cloudMode, refresh]);

  useEffect(() => {
    const original = window.fetch.bind(window); network.current = original;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { void sync(); }, 5000); };
    // Install before mounting pages so both prepared browsers save into their own IndexedDB.
    const wrapped: typeof fetch = async (input, init) => {
      const response = await offlineFetch(input, init, original);
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.origin);
      const method = init?.method || (input instanceof Request ? input.method : 'GET');
      if (response.ok && isBusinessMutation(url, method)) { void refresh().catch(() => {}); schedule(); }
      return response;
    };
    window.fetch = wrapped;
    const reconnect = () => { setOnline(navigator.onLine); if (navigator.onLine) void sync(); };
    const focus = () => { if (document.visibilityState === 'visible') void sync(); };
    const changed = (event: MessageEvent) => { if (event.data?.type === 'ERP_DATA_CHANGED') { void refresh().catch(() => {}); schedule(); } };
    const click = (event: MouseEvent) => {
      if (navigator.onLine || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element)?.closest?.('a');
      if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, location.href);
      if (url.origin === location.origin && url.pathname.startsWith('/company')) { event.preventDefault(); location.assign(url); }
    };
    window.addEventListener('online', reconnect); window.addEventListener('offline', reconnect);
    document.addEventListener('visibilitychange', focus); document.addEventListener('click', click, true);
    navigator.serviceWorker?.addEventListener('message', changed);
    const interval = setInterval(() => { if (!document.hidden && navigator.onLine) void sync(); }, 300_000);
    void (async () => {
      try {
        const local = await refresh();
        setOnline(navigator.onLine);
        if (active) setReady(true);
        if ((process.env.NODE_ENV === 'production' || process.env.NEXT_PUBLIC_ERP_OFFLINE_DEV === '1') && 'serviceWorker' in navigator) {
          await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
          registration.current = await new Promise<ServiceWorkerRegistration>((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('Offline worker did not start. Reload online to retry.')), 10_000);
            navigator.serviceWorker.ready.then(value => { clearTimeout(timeout); resolve(value); }, failure => { clearTimeout(timeout); reject(failure); });
          });
          if (active) {
            setWorkerAvailable(true);
            const downloaded = await workspaceReady(registration.current); setCached(downloaded);
            if (local.role && local.ready && !downloaded && navigator.onLine) {
              setProgress('Updating offline pages…');
              await prepareWorkspace(registration.current, setProgress);
              setCached(true); setProgress('Offline pages are up to date.');
            }
          }
        }
      } catch (failure) { if (active) setError(failure instanceof Error ? failure.message : 'Offline initialization failed.'); }
      finally { if (active) { setReady(true); void sync(); } }
    })();
    return () => {
      active = false; clearTimeout(timer); clearInterval(interval);
      if (window.fetch === wrapped) window.fetch = original;
      window.removeEventListener('online', reconnect); window.removeEventListener('offline', reconnect);
      document.removeEventListener('visibilitychange', focus); document.removeEventListener('click', click, true);
      navigator.serviceWorker?.removeEventListener('message', changed);
    };
  }, [refresh, sync]);
  const prepare = useCallback(async (role?: DeviceRole) => {
    if (!registration.current || !network.current) { setError('Offline use requires HTTPS and a production build.'); return; }
    preparing.current = true; setSyncing(true); setError('');
    try {
      const selected = role || (await getOfflineStatus()).role;
      if (!selected) throw new Error('Choose Laptop or Phone for this device.');
      setProgress(`Preparing ${selected}…`);
      await prepareWorkspace(registration.current, setProgress); setCached(true);
      await prepareDevice(network.current, selected, setProgress);
      await navigator.storage?.persist?.(); await refresh();
      setProgress(`Ready for offline use. This ${selected} uses ${selected === 'laptop' ? 'odd' : 'even'} bill and challan numbers.`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Preparation failed. Please retry while online.'); }
    finally { preparing.current = false; setSyncing(false); }
  }, [refresh]);
  const resolve = useCallback(async (table: SyncTable, id: string, local: boolean) => {
    try {
      if ((await getOfflineStatus()).role) await resolveOfflineConflict(table, id, local ? 'local' : 'server');
      else if (network.current) setLaptop(await syncJson<LaptopStatus>(network.current, '/api/local-sync', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'resolve', table, id, choice: local ? 'local' : 'cloud' }),
      }));
      await refresh(); await sync();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Conflict could not be resolved.'); }
  }, [refresh, sync]);
  const exportLocal = useCallback(async () => {
    const data = await offlineTransaction(false, state => ({ version: 1, exportedAt: new Date().toISOString(), device: state.metadata,
      records: [...state.records.values()], pending: state.pending, conflicts: [...state.conflicts.values()] }));
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const role = (await getOfflineStatus()).role || 'device';
    const link = document.createElement('a'); link.href = url; link.download = `erp-${role}-backup-${new Date().toISOString().slice(0, 10)}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }, []);
  if (!ready) return <div className="p-8 text-sm text-zinc-600">Opening local workspace…</div>;
  const blocked = cloudMode && (!device?.ready || device.locked);
  return <Context.Provider value={{ device, laptop, cloudMode, online, syncing, progress, error, cached, workerAvailable, conflicts, sync, prepare, resolve, exportLocal }}>
    {blocked ? <div className="workspace-setup min-h-screen bg-zinc-100 p-4 sm:p-8"><div className="mx-auto max-w-2xl"><OfflineSettings /></div></div> : children}
  </Context.Provider>;
}

export function SyncStatus() {
  const { device, laptop, cloudMode, online, syncing, error } = useOfflineWorkspace();
  const count = device?.role ? device.pendingCount : laptop?.pending || 0;
  const conflicts = device?.role ? device.conflictCount : laptop?.conflicts.length || 0;
  const warnings = device?.role ? device.recordWarnings.length : laptop?.recordWarnings?.length || 0;
  const label = syncing ? 'Syncing' : cloudMode && !device?.ready ? 'Set up device' : conflicts + warnings ? `${conflicts + warnings} to review` : !online ? `Offline${count ? ` · ${count} pending` : ''}` : error ? 'Sync needs attention' : laptop && !laptop.configured ? 'Set up sync' : count ? `${count} pending` : 'Synced';
  return <Link href="/company/offline" title={label} className="flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100">
    {syncing ? <RefreshCw size={16} className="animate-spin" /> : !online ? <CloudOff size={16} /> : <Cloud size={16} />}
    <span className="hidden sm:inline">{label}</span>{count > 0 && <span className="sm:hidden">{count}</span>}
  </Link>;
}

export function OfflineSettings() {
  const state = useOfflineWorkspace();
  const browserDevice = Boolean(state.device?.role);
  const pending = browserDevice ? state.device!.pendingCount : state.laptop?.pending || 0;
  const lastSync = browserDevice ? state.device?.lastSyncAt : state.laptop?.lastSyncAt;
  const conflicts = browserDevice ? state.conflicts.map(row => ({ ...row, local: row.local.data, cloud: row.server })) : state.laptop?.conflicts || [];
  const warnings = browserDevice ? state.device?.recordWarnings || [] : state.laptop?.recordWarnings || [];
  const setupDisabled = state.syncing || !state.online || !state.workerAvailable;
  return <section className="rounded-lg border border-zinc-200 bg-white p-4 sm:p-6 space-y-4 text-sm">
    <div><h1 className="text-lg font-bold text-zinc-900">Offline & automatic sync</h1><p className="mt-1 text-zinc-600">Laptop: odd numbers. Phone: even numbers. Converting a challan keeps its number.</p></div>
    <dl className="grid grid-cols-2 gap-3 rounded-md bg-zinc-50 p-3 text-xs">
      <div><dt className="text-zinc-500">This device</dt><dd className="font-semibold">{state.device?.role === 'laptop' ? 'Laptop · odd' : state.device?.role === 'phone' ? 'Phone · even' : state.cloudMode ? 'Choose Laptop or Phone' : 'Local laptop · odd'}</dd></div>
      <div><dt className="text-zinc-500">Connection</dt><dd>{state.online ? 'Online' : 'Offline'}</dd></div>
      <div><dt className="text-zinc-500">Waiting to sync</dt><dd>{pending}</dd></div>
      <div><dt className="text-zinc-500">Last sync</dt><dd>{lastSync ? new Date(lastSync).toLocaleString('en-IN') : 'Not synced yet'}</dd></div>
    </dl>
    {state.cloudMode && !browserDevice && <div className="space-y-3">
      <p className="text-zinc-600">Use this same website on both devices. Choose the device you are using now; its records and pages will download for offline use.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-3">
          <h2 className="font-semibold text-zinc-900">Office laptop</h2>
          <p className="text-zinc-600">Save offline and issue odd bill and challan numbers.</p>
          <button type="button" disabled={setupDisabled} onClick={() => void state.prepare('laptop')} className="min-h-11 w-full rounded-md bg-[#420f48] px-4 font-semibold text-white disabled:opacity-50">Set up this laptop</button>
        </div>
        <div className="space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-3">
          <h2 className="font-semibold text-zinc-900">Phone</h2>
          <p className="text-zinc-600">Save offline and issue even bill and challan numbers.</p>
          <button type="button" disabled={setupDisabled} onClick={() => void state.prepare('phone')} className="min-h-11 w-full rounded-md bg-[#420f48] px-4 font-semibold text-white disabled:opacity-50">Set up this phone</button>
        </div>
      </div>
      <p className="text-xs text-zinc-500">Choose once on each device and keep using the same browser. One laptop and one phone can be paired.</p>
    </div>}
    {state.error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-red-800">{state.error}</p>}
    {state.progress && <p role="status" className="text-zinc-700">{state.progress}</p>}
    {state.laptop?.restorePending && <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-amber-900">This backup needs one successful cloud sync before creating new bills or challans. This protects numbers issued after the backup.</p>}
    {warnings.map(warning => <p key={`${warning.table}:${warning.id}`} role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-amber-900">{warning.message} <Link className="underline" href={`/company/sales/create?edit=${encodeURIComponent(warning.id)}`}>Review invoice</Link></p>)}
    {!browserDevice && !state.cloudMode && <p className="text-zinc-600">This is the older local laptop app. Use the shared website to set up the laptop and phone for offline use.</p>}
    {(browserDevice || state.cloudMode) && <p className="text-zinc-600">Once prepared, this browser saves immediately on this device. Sync runs after saves, when the app opens, on reconnect, and every five minutes while the app is open. Open the app online to finish syncing after it has been closed.</p>}
    {!state.workerAvailable && <p className="text-amber-800">Offline access requires a production build served over HTTPS.</p>}
    <div className="flex flex-wrap gap-2">
      {browserDevice && state.device?.locked && <button type="button" disabled={!state.online} onClick={() => { void fetch('/api/auth/logout', { method: 'POST' }).finally(() => location.assign('/login')); }} className="min-h-11 rounded-md bg-[#420f48] px-4 font-semibold text-white disabled:opacity-50">Sign in again</button>}
      {(browserDevice || !state.cloudMode) && <button type="button" disabled={state.syncing || !state.online} onClick={() => void state.sync()} className="min-h-11 rounded-md bg-[#420f48] px-4 font-semibold text-white disabled:opacity-50">{state.syncing ? 'Working…' : 'Sync now'}</button>}
      {browserDevice && <button type="button" disabled={setupDisabled} onClick={() => void state.prepare()} className="min-h-11 rounded-md border border-zinc-300 px-4 font-medium disabled:opacity-50">{state.cached && state.device?.ready ? 'Update offline download' : 'Finish device setup'}</button>}
      {browserDevice && <button type="button" onClick={() => void state.exportLocal()} className="min-h-11 rounded-md border border-zinc-300 px-4">Download device backup</button>}
      {browserDevice && state.device?.ready && !state.device.locked && <a href="/company/dashboard" className="min-h-11 inline-flex items-center rounded-md border border-zinc-300 px-4">Open workspace</a>}
    </div>
    {browserDevice && <p className="text-xs text-zinc-500">Offline pages: {state.cached ? 'downloaded' : 'download needed'}. Keep browser storage to retain unsynced work.</p>}
    {conflicts.map(conflict => <div key={`${conflict.table}:${conflict.id}`} className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3">
      <p className="font-semibold">Review {conflict.table}: {String(conflict.local?.invoiceNumber || conflict.local?.challanNumber || conflict.local?.name || conflict.id)}</p>
      <p className="text-xs">{conflict.reason}</p>
      <div className="grid gap-2 sm:grid-cols-2"><details><summary>On this device</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(conflict.local, null, 2)}</pre></details><details><summary>In the cloud</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(conflict.cloud.data, null, 2)}</pre></details></div>
      <div className="flex flex-wrap gap-2"><button type="button" disabled={state.syncing} onClick={() => void state.resolve(conflict.table, conflict.id, true)} className="min-h-11 rounded border border-amber-400 bg-white px-3">Use this device’s version</button><button type="button" disabled={state.syncing} onClick={() => void state.resolve(conflict.table, conflict.id, false)} className="min-h-11 rounded border border-amber-400 bg-white px-3">Use cloud version</button></div>
    </div>)}
  </section>;
}
