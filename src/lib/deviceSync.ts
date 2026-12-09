import { applySyncResponse, configureOfflineDevice, getOfflineStatus, getPendingOperations, releasePendingOperations, seedOfflineDatabase, setOfflineUser } from './offline/database';
import type { JsonObject, SyncRecord, SyncResponse, SyncTable } from './sync/protocol';

export interface LocalConflict { table: SyncTable; id: string; local: JsonObject | null; cloud: SyncRecord; reason: string }
export interface LaptopStatus {
  deviceId: string; role: 'laptop' | 'phone'; cursor: number; configured: boolean;
  pending: number; conflicts: LocalConflict[]; lastSyncAt: string | null; error?: string | null;
  restorePending?: boolean; recordWarnings?: { table: SyncTable; id: string; message: string }[];
}
export async function syncJson<T>(network: typeof fetch, path: string, init?: RequestInit): Promise<T> {
  const response = await network(path, { ...init, cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || (response.status === 401 ? 'Sign in online to resume sync.' : `Sync failed (${response.status}).`));
  return body as T;
}
function validateResponse(response: SyncResponse, cursor: number, operationIds: string[]) {
  const invalid = () => { throw new Error('The sync server returned an invalid response. Your pending changes remain saved.'); };
  if (response?.version !== 1 || !Number.isSafeInteger(response.cursor) || response.cursor < cursor ||
      typeof response.hasMore !== 'boolean' || !Array.isArray(response.changes) || !Array.isArray(response.results) ||
      (response.hasMore && response.cursor === cursor) || response.results.length !== operationIds.length ||
      (response.numberFloor !== undefined && (!Number.isSafeInteger(response.numberFloor) || response.numberFloor < 0))) invalid();
  const expected = new Set(operationIds);
  for (const result of response.results) {
    if (!expected.delete(result.operationId) || !['applied', 'conflict'].includes(result.status) || !result.record) invalid();
  }
}
export async function syncPhone(network: typeof fetch) {
  for (let pages = 0; pages < 30; pages++) {
    const state = await getOfflineStatus();
    if (!state.ready || state.locked || state.role !== 'phone' || !state.deviceId) return;
    const operations = await getPendingOperations(100);
    try {
      const response = await syncJson<SyncResponse>(network, '/api/sync', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 1, deviceId: state.deviceId, role: 'phone', cursor: state.cursor || 0, operations }),
      });
      validateResponse(response, state.cursor || 0, operations.map(operation => operation.operationId));
      await applySyncResponse(response);
      const after = await getOfflineStatus();
      if (!response.hasMore && after.syncableCount === 0) return;
    } catch (error) { await releasePendingOperations(operations.map(operation => operation.operationId)); throw error; }
  }
  throw new Error('More records are waiting. Sync again to finish the next batch.');
}
/** Seed only from accepted cloud revisions, never from another device's unsent edits. */
export async function preparePhone(network: typeof fetch, progress: (message: string) => void) {
  const state = await getOfflineStatus();
  if (state.role && state.role !== 'phone') throw new Error('This browser is already paired as a laptop.');
  const auth = await syncJson<{ user: JsonObject | null }>(network, '/api/auth/me');
  if (!auth.user) throw new Error('Sign in online before preparing this phone.');
  const cloud = await syncJson<{ configured: boolean; hasRecords: boolean }>(network, '/api/sync');
  if (!cloud.configured) throw new Error('The cloud PostgreSQL connection has not been configured.');
  if (!cloud.hasRecords) throw new Error('Sync the laptop first so this phone can download the existing business records.');
  const deviceId = state.deviceId || crypto.randomUUID();
  await configureOfflineDevice({ deviceId, role: 'phone' });
  if (state.ready) { await setOfflineUser(auth.user); await syncPhone(network); return; }
  const records = new Map<string, SyncRecord>();
  const history: SyncRecord[] = [];
  let cursor = 0;
  let numberFloor = 0;
  for (let page = 0; page < 200; page++) {
    progress(`Downloading records (${records.size})…`);
    const response = await syncJson<SyncResponse>(network, '/api/sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: 1, deviceId, role: 'phone', cursor, operations: [] }),
    });
    validateResponse(response, cursor, []);
    numberFloor = Math.max(numberFloor, response.numberFloor || 0);
    for (const { record } of response.changes) {
      records.set(`${record.table}:${record.id}`, record);
      history.push(record);
    }
    if (response.hasMore && response.cursor <= cursor) throw new Error('Cloud download did not advance. Please retry.');
    cursor = response.cursor;
    if (!response.hasMore) { await seedOfflineDatabase({ records: history, user: auth.user, cursor, numberFloor }); return; }
  }
  throw new Error('The initial download is too large. Please contact support.');
}
export async function prepareWorkspace(registration: ServiceWorkerRegistration, progress: (message: string) => void) {
  const active = registration.active;
  if (!active) throw new Error('The offline worker is still starting. Please retry.');
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel();
    let timer = setTimeout(() => finish(new Error('Workspace download timed out. Please retry.')), 60_000);
    function finish(error?: Error) { clearTimeout(timer); channel.port1.close(); if (error) reject(error); else resolve(); }
    channel.port1.onmessage = ({ data }) => {
      if (data.error) return finish(new Error(data.error));
      if (data.done) return finish();
      clearTimeout(timer); timer = setTimeout(() => finish(new Error('Workspace download timed out. Please retry.')), 60_000);
      progress(`Downloading pages and assets (${data.progress}/${data.total})…`);
    };
    active.postMessage({ type: 'ERP_PREPARE' }, [channel.port2]);
  });
}
export async function workspaceReady(registration: ServiceWorkerRegistration) {
  if (!registration.active) return false;
  return new Promise<boolean>(resolve => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { channel.port1.close(); resolve(false); }, 3000);
    channel.port1.onmessage = ({ data }) => { clearTimeout(timer); channel.port1.close(); resolve(Boolean(data.ready)); };
    registration.active!.postMessage({ type: 'ERP_CACHE_STATUS' }, [channel.port2]);
  });
}
