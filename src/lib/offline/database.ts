import { syncTables, type DeviceRole, type JsonObject, type SyncOperation, type SyncRecord, type SyncResponse, type SyncTable } from '../sync/protocol';
import { recordWarning } from '../sync/records';

const DATABASE_NAME = 'sharda-erp-offline-v1';
const STORES = ['records', 'outbox', 'metadata', 'conflicts'] as const;
type StoredRecord = SyncRecord & { key: string };
type Pending = SyncOperation & { key: string; sequence: number; inFlight: boolean };
export interface OfflineConflict { key: string; table: SyncTable; id: string; local: SyncRecord; server: SyncRecord; reason: string }
export interface OfflineMetadata {
  key: 'device'; deviceId: string; role: DeviceRole; ready: boolean; locked: boolean;
  user: JsonObject | null; cursor: number; sequence: number; lastSyncAt: string | null; highWater: number;
  logoutPending?: boolean; requiresLogin?: boolean; loginPendingAt?: number;
}
export type OfflineTables = Record<SyncTable, JsonObject[]>;
const entityKey = (table: SyncTable, id: string) => `${table}:${id}`;
let databasePromise: Promise<IDBDatabase> | undefined;

function request<T>(value: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { value.onsuccess = () => resolve(value.result); value.onerror = () => reject(value.error); });
}

function openDatabase() {
  if (!globalThis.indexedDB) return Promise.reject(new Error('Offline storage is unavailable in this browser.'));
  databasePromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const value = indexedDB.open(DATABASE_NAME, 1);
    value.onupgradeneeded = () => { for (const store of STORES) value.result.createObjectStore(store, { keyPath: 'key' }); };
    value.onsuccess = () => { value.result.onversionchange = () => { value.result.close(); databasePromise = undefined; }; resolve(value.result); };
    value.onerror = () => { databasePromise = undefined; reject(value.error); };
    value.onblocked = () => reject(new Error('Close other ERP tabs to finish upgrading offline storage.'));
  });
  return databasePromise;
}

/** Every local business change and its sync operation commit in the same IDB transaction. */
export async function offlineTransaction<T>(write: boolean, work: (state: OfflineTransaction) => T): Promise<T> {
  const database = await openDatabase();
  const transaction = database.transaction([...STORES], write ? 'readwrite' : 'readonly');
  const finished = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error('Offline save was cancelled.'));
    transaction.onerror = () => { /* onabort provides the final failure */ };
  });
  // Attach the rejection handler before doing work, including deliberate transaction aborts.
  void finished.catch(() => {});
  try {
    const [records, pending, metadata, conflicts] = await Promise.all([
      request(transaction.objectStore('records').getAll()) as Promise<StoredRecord[]>,
      request(transaction.objectStore('outbox').getAll()) as Promise<Pending[]>,
      request(transaction.objectStore('metadata').get('device')) as Promise<OfflineMetadata | undefined>,
      request(transaction.objectStore('conflicts').getAll()) as Promise<OfflineConflict[]>,
    ]);
    const state = new OfflineTransaction(transaction, records, pending, metadata, conflicts);
    const result = work(state);
    if (write && state.metadata) transaction.objectStore('metadata').put(state.metadata);
    await finished;
    return result;
  } catch (error) {
    try { transaction.abort(); } catch { /* The transaction may already have aborted. */ }
    await finished.catch(() => {});
    throw error;
  }
}

export class OfflineTransaction {
  records: Map<string, StoredRecord>;
  pending: Pending[];
  conflicts: Map<string, OfflineConflict>;
  constructor(private transaction: IDBTransaction, records: StoredRecord[], pending: Pending[], public metadata: OfflineMetadata | undefined, conflicts: OfflineConflict[]) {
    this.records = new Map(records.map(record => [record.key, record]));
    this.pending = pending.sort((a, b) => a.sequence - b.sequence);
    this.conflicts = new Map(conflicts.map(conflict => [conflict.key, conflict]));
  }
  rows(table: SyncTable): JsonObject[] {
    return [...this.records.values()].filter(record => record.table === table && !record.deleted && record.data).map(record => record.data!);
  }
  tables(): OfflineTables { return Object.fromEntries(syncTables.map(table => [table, this.rows(table)])) as OfflineTables; }
  get(table: SyncTable, id: string) { return this.records.get(entityKey(table, id)); }
  store(record: SyncRecord) {
    const value = { ...record, key: entityKey(record.table, record.id) };
    this.records.set(value.key, value);
    this.transaction.objectStore('records').put(value);
    if (this.metadata && record.data) {
      const number = record.table === 'SaleInvoice' ? record.data.invoiceNumber : record.table === 'DeliveryChallan' ? record.data.challanNumber : undefined;
      if (typeof number === 'string' && /^\d+$/.test(number) && Number.isSafeInteger(Number(number)) &&
          (!this.metadata.ready || Number(number) % 2 === (this.metadata.role === 'phone' ? 0 : 1))) {
        this.metadata.highWater = Math.max(this.metadata.highWater, Number(number));
      }
    }
  }
  removePending(operationId: string) {
    this.pending = this.pending.filter(operation => operation.operationId !== operationId);
    this.transaction.objectStore('outbox').delete(operationId);
  }
  savePending(operation: Pending) {
    this.pending = this.pending.filter(value => value.operationId !== operation.operationId);
    this.pending.push(operation);
    this.pending.sort((a, b) => a.sequence - b.sequence);
    this.transaction.objectStore('outbox').put(operation);
  }
  saveConflict(conflict: OfflineConflict) {
    this.conflicts.set(conflict.key, conflict); this.transaction.objectStore('conflicts').put(conflict);
  }
  removeConflict(key: string) { this.conflicts.delete(key); this.transaction.objectStore('conflicts').delete(key); }
  put(table: SyncTable, data: JsonObject) {
    if (typeof data.id !== 'string' || !data.id) throw new Error('A permanent record ID is required.');
    this.mutate(table, data.id, data);
  }
  delete(table: SyncTable, id: string) { this.mutate(table, id, null); }
  private mutate(table: SyncTable, id: string, data: JsonObject | null) {
    if (!this.metadata?.ready || this.metadata.locked) throw new Error('Unlock and initialize this device before saving.');
    const key = entityKey(table, id);
    if (this.conflicts.has(key)) throw new Error('Resolve the sync conflict for this record before editing it.');
    const previous = this.get(table, id);
    const record: SyncRecord = { table, id, revision: previous?.revision ?? 0, deleted: !data, data };
    this.store(record);
    const existing = this.pending.findLast(operation => operation.table === table && operation.entityId === id && !operation.inFlight);
    const operationId = existing?.operationId || newOfflineId();
    this.savePending({ key: operationId, operationId, table, entityId: id, baseRevision: record.revision,
      kind: data ? 'put' : 'delete', data, sequence: existing?.sequence ?? ++this.metadata.sequence, inFlight: false });
  }
  nextNumber(allocate = false) {
    if (!this.metadata) throw new Error('Choose a device before creating a document.');
    const parity = this.metadata.role === 'phone' ? 0 : 1;
    let number = Math.max(1, this.metadata.highWater + 1);
    if (number % 2 !== parity) number++;
    if (!Number.isSafeInteger(number)) throw new Error('Document number limit reached.');
    if (allocate) this.metadata.highWater = number;
    return String(number);
  }
}

export function newOfflineId() { return globalThis.crypto.randomUUID(); }

export async function configureOfflineDevice({ deviceId, role }: { deviceId: string; role: DeviceRole }) {
  if (!deviceId || !['phone', 'laptop'].includes(role)) throw new Error('Choose a valid device and role.');
  return offlineTransaction(true, state => {
    if (state.metadata && (state.metadata.deviceId !== deviceId || state.metadata.role !== role)) {
      throw new Error('This browser is already paired. Its device identity and odd/even role cannot be changed.');
    }
    state.metadata ??= { key: 'device', deviceId, role, ready: false, locked: true, user: null, cursor: 0, sequence: 0, lastSyncAt: null, highWater: 0 };
  });
}

export async function seedOfflineDatabase({ records, user, cursor, numberFloor }: { records: SyncRecord[]; user?: JsonObject | null; cursor?: number; numberFloor?: number }) {
  return offlineTransaction(true, state => {
    if (!state.metadata) throw new Error('Configure this device before downloading its data.');
    if (numberFloor !== undefined) {
      if (!Number.isSafeInteger(numberFloor) || numberFloor < 0) throw new Error('Invalid document number floor.');
      state.metadata.highWater = Math.max(state.metadata.highWater, numberFloor);
    }
    for (const record of records) {
      if (!syncTables.includes(record.table) || (record.data && record.data.id !== record.id)) throw new Error('Invalid record in offline snapshot.');
      if (!state.pending.some(operation => operation.table === record.table && operation.entityId === record.id)) {
        const previous = state.get(record.table, record.id);
        if (!previous || record.revision >= previous.revision) state.store(record);
      }
    }
    state.metadata.ready = true;
    if (user !== undefined) {
      if (user && (state.metadata.requiresLogin || state.metadata.logoutPending)) throw new Error('Sign in again before unlocking this device.');
      state.metadata.user = safeOfflineUser(user); state.metadata.locked = !user;
    }
    if (cursor !== undefined) state.metadata.cursor = cursor;
  });
}

export async function setOfflineUser(user: JsonObject | null, { explicitLogin = false }: { explicitLogin?: boolean } = {}) {
  return offlineTransaction(true, state => {
    if (!state.metadata) return;
    if (user && (state.metadata.requiresLogin || state.metadata.logoutPending) && !explicitLogin) throw new Error('Sign in again before unlocking this device.');
    state.metadata.user = safeOfflineUser(user); state.metadata.locked = !user;
    if (user && explicitLogin) { state.metadata.requiresLogin = false; state.metadata.logoutPending = false; state.metadata.loginPendingAt = undefined; }
  });
}

export async function beginOfflineLogout() {
  return offlineTransaction(true, state => {
    if (state.metadata) { state.metadata.user = null; state.metadata.locked = true; state.metadata.logoutPending = true; state.metadata.requiresLogin = true; state.metadata.loginPendingAt = undefined; }
  });
}
export async function finishOfflineLogout() {
  return offlineTransaction(true, state => { if (state.metadata) state.metadata.logoutPending = false; });
}
export async function markOfflineLogin(pending: boolean) {
  return offlineTransaction(true, state => { if (state.metadata) state.metadata.loginPendingAt = pending ? Date.now() : undefined; });
}

function safeOfflineUser(user: JsonObject | null): JsonObject | null {
  if (!user) return null;
  const fields = ['userId', 'id', 'username', 'name', 'role', 'rememberMe'];
  return Object.fromEntries(fields.filter(field => user[field] !== undefined).map(field => [field, user[field]]));
}

export async function getOfflineStatus() {
  return offlineTransaction(false, state => ({ ...state.metadata, ready: state.metadata?.ready ?? false,
    locked: state.metadata?.locked ?? true, pendingCount: state.pending.length, conflictCount: state.conflicts.size,
    // Earlier app versions stored only a locked, empty user after logout. Keep that intent on upgrade.
    requiresLogin: state.metadata?.requiresLogin ?? !!(state.metadata?.ready && state.metadata.locked && !state.metadata.user),
    logoutPending: state.metadata?.logoutPending ?? !!(state.metadata?.ready && state.metadata.locked && !state.metadata.user),
    syncableCount: state.pending.filter(operation => !state.conflicts.has(entityKey(operation.table, operation.entityId))).length,
    recordWarnings: [...state.records.values()].flatMap(record => {
      const message = !record.deleted && record.data ? record.warning || recordWarning(record.table, record.data) : undefined;
      return message ? [{ table: record.table, id: record.id, message }] : [];
    }) }));
}

export async function getPendingOperations(limit = 500): Promise<SyncOperation[]> {
  return offlineTransaction(true, state => {
    if (!state.metadata || state.metadata.locked) return [];
    const seen = new Set<string>();
    const operations: SyncOperation[] = [];
    for (const operation of state.pending) {
      const key = entityKey(operation.table, operation.entityId);
      if (seen.has(key)) continue;
      seen.add(key);
      if (state.conflicts.has(key) || operations.length >= limit) continue;
      state.savePending({ ...operation, inFlight: true });
      const { operationId, table, entityId, baseRevision, kind, data } = operation;
      operations.push({ operationId, table, entityId, baseRevision, kind, data });
    }
    return operations;
  });
}

/** Keep retry operation IDs and payloads frozen after an ambiguous network failure. */
export async function releasePendingOperations(operationIds: string[]) { void operationIds; /* getPendingOperations retries frozen in-flight operations. */ }

export async function applySyncResponse(response: SyncResponse) {
  return offlineTransaction(true, state => {
    if (!state.metadata) throw new Error('Device is not configured.');
    const acknowledged = new Set<string>();
    for (const result of response.results) {
      const operation = state.pending.find(value => value.operationId === result.operationId);
      if (!operation) continue;
      const key = entityKey(operation.table, operation.entityId);
      if (result.status === 'conflict') {
        const local = state.get(operation.table, operation.entityId)!;
        state.saveConflict({ key, table: operation.table, id: operation.entityId, local, server: result.record, reason: result.reason || 'This record was changed on the other device.' });
        continue;
      }
      state.removePending(operation.operationId);
      acknowledged.add(key);
      const following = state.pending.filter(value => value.table === operation.table && value.entityId === operation.entityId);
      if (following.length) {
        for (const queued of following) state.savePending({ ...queued, baseRevision: result.record.revision, data: mergeReceipts(result.record.data, queued.data) });
        const current = state.get(operation.table, operation.entityId)!;
        // Payment-only server merges can contain receipts added by the other device.
        state.store({ ...current, revision: result.record.revision, data: mergeReceipts(result.record.data, current.data) });
      } else state.store(result.record);
    }
    for (const change of response.changes) {
      const record = change.record;
      const previous = state.get(record.table, record.id);
      if (previous && previous.revision >= record.revision) continue;
      const key = entityKey(record.table, record.id);
      if (state.pending.some(value => value.table === record.table && value.entityId === record.id)) {
        if (!acknowledged.has(key)) state.saveConflict({ key, table: record.table, id: record.id, local: previous!, server: record, reason: 'This record was changed on the other device while your edit was waiting to sync.' });
      } else state.store(record);
    }
    state.metadata.cursor = Math.max(state.metadata.cursor, response.cursor);
    state.metadata.lastSyncAt = new Date().toISOString();
  });
}

function mergeReceipts(server: JsonObject | null, local: JsonObject | null): JsonObject | null {
  if (!server || !local || typeof server.paymentsJson !== 'string' || typeof local.paymentsJson !== 'string') return local;
  try {
    const remote = JSON.parse(server.paymentsJson) as JsonObject[];
    const current = JSON.parse(local.paymentsJson) as JsonObject[];
    const ids = new Set(current.map(payment => payment.id));
    const merged = [...remote.filter(payment => !ids.has(payment.id)), ...current];
    const paid = merged.reduce((sum, payment) => sum + Math.round(Number(payment.amount) * 100), 0);
    const due = Math.round(Number(local.invoiceAmount) * 100) - paid;
    return { ...local, paymentsJson: JSON.stringify(merged), paidAmount: paid / 100, dueAmount: Math.max(0, due) / 100, paymentStatus: paid === 0 ? 'Unpaid' : due <= 0 ? 'Paid' : 'Partially Paid' };
  } catch { return local; }
}

export async function listOfflineConflicts() { return offlineTransaction(false, state => [...state.conflicts.values()]); }
export async function resolveOfflineConflict(table: SyncTable, id: string, choice: 'server' | 'local') {
  return offlineTransaction(true, state => {
    const key = entityKey(table, id);
    const conflict = state.conflicts.get(key);
    if (!conflict) return;
    const local = state.get(table, id)!;
    for (const operation of [...state.pending]) if (operation.table === table && operation.entityId === id) state.removePending(operation.operationId);
    state.removeConflict(key);
    state.store(conflict.server);
    if (choice === 'local') {
      if (local.deleted) state.delete(table, id); else state.put(table, mergeReceipts(conflict.server.data, local.data)!);
    }
  });
}

/** For tests and a deliberate device reset after exporting unsynced records. */
export async function resetOfflineDatabase() {
  if (databasePromise) (await databasePromise).close();
  databasePromise = undefined;
  await request(indexedDB.deleteDatabase(DATABASE_NAME));
}
