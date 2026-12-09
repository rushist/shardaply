import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { IDBFactory } from 'fake-indexeddb';
import { offlineRoutes } from '../pwaRoutes';

const origin = 'https://erp.example';
const compiled = build({ entryPoints: ['src/service-worker.ts'], bundle: true, write: false, platform: 'browser', format: 'iife',
  define: { __ERP_ASSETS__: '[]', __ERP_VERSION__: '"test"' }, logLevel: 'silent' });
type WorkerEvent = { request?: Request; data?: unknown; ports?: unknown[]; respondWith?: (response: Promise<Response>) => void; waitUntil: (work: Promise<unknown>) => void };
type Listener = (event: WorkerEvent) => void;

async function seed(factory: IDBFactory, role: 'phone' | 'laptop', locked: boolean) {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = factory.open('sharda-erp-offline-v1', 1);
    open.onupgradeneeded = () => { for (const store of ['records', 'outbox', 'metadata', 'conflicts']) open.result.createObjectStore(store, { keyPath: 'key' }); };
    open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error);
  });
  const transaction = database.transaction('metadata', 'readwrite');
  transaction.objectStore('metadata').put({ key: 'device', deviceId: 'device-12345678', role, ready: true, locked,
    user: { userId: 'operator', name: 'Operator', role: 'Super Admin' }, cursor: 0, sequence: 0, lastSyncAt: null, highWater: 0 });
  await new Promise<void>((resolve, reject) => { transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); });
  database.close();
}

async function harness({ role = 'phone', locked = false }: { role?: 'phone' | 'laptop' | null; locked?: boolean } = {}) {
  const indexedDB = new IDBFactory();
  if (role) await seed(indexedDB, role, locked);
  let online = true;
  const requests: string[] = [];
  const messages: unknown[] = [];
  const listeners = new Map<string, Listener>();
  // CacheStorage persists bytes, not live Response streams. Recreate a fresh body on every match.
  const cacheStores = new Map<string, Map<string, { bytes: ArrayBuffer; status: number; headers: Headers }>>();
  const cacheKey = (input: RequestInfo | URL) => new URL(input instanceof Request ? input.url : String(input), origin).href;
  const caches = {
    keys: async () => [...cacheStores.keys()], delete: async (key: string) => cacheStores.delete(key),
    open: async (name: string) => {
      if (!cacheStores.has(name)) cacheStores.set(name, new Map());
      const store = cacheStores.get(name)!;
      return {
        match: async (input: RequestInfo | URL) => {
          const saved = store.get(cacheKey(input));
          return saved ? new Response(saved.bytes.slice(0), { status: saved.status, headers: saved.headers }) : undefined;
        },
        put: async (input: RequestInfo | URL, response: Response) => {
          store.set(cacheKey(input), { bytes: await response.arrayBuffer(), status: response.status, headers: new Headers(response.headers) });
        },
      };
    },
  };
  const network: typeof fetch = async input => {
    const url = cacheKey(input); requests.push(url);
    if (!online) throw new TypeError('Network disconnected');
    const pathname = new URL(url).pathname;
    const response = pathname.startsWith('/_next/') || pathname.endsWith('.png') ? new Response('asset', { headers: { 'Content-Type': 'text/javascript' } }) :
      pathname.startsWith('/api/') ? Response.json({ fromNetwork: true }) : new Response(`<!doctype html><title>Workspace</title><script src="/_next/static/chunks/page.js"></script><p>${pathname}</p>`, { headers: { 'Content-Type': 'text/html' } });
    Object.defineProperty(response, 'url', { value: url });
    return response;
  };
  runInNewContext((await compiled).outputFiles[0].text, { indexedDB, Request, Response, Blob, URL, TextEncoder, TextDecoder, crypto: webcrypto,
    location: { origin }, console, fetch: network, caches,
    addEventListener: (type: string, listener: Listener) => { listeners.set(type, listener); },
    clients: { matchAll: async () => [{ postMessage: (message: unknown) => messages.push(message) }], claim: async () => {} }, skipWaiting: async () => {},
  });
  async function message(type: string) {
    const progress: { done?: boolean; error?: string; ready?: boolean }[] = [];
    const work: Promise<unknown>[] = [];
    listeners.get('message')!({ data: { type }, ports: [{ postMessage: (data: { done?: boolean; error?: string; ready?: boolean }) => progress.push(data) }], waitUntil: promise => { work.push(promise); } });
    await Promise.all(work); return progress;
  }
  async function dispatch(input: string, { navigate = false, ...init }: RequestInit & { navigate?: boolean } = {}) {
    const request = new Request(new URL(input, origin), init);
    if (navigate) Object.defineProperty(request, 'mode', { value: 'navigate' });
    let response: Promise<Response> | undefined;
    const work: Promise<unknown>[] = [];
    listeners.get('fetch')!({ request, respondWith: value => { response = value; }, waitUntil: promise => { work.push(promise); } });
    if (!response) throw new Error('Worker did not handle this request.');
    const result = await response; await Promise.all(work);
    return { response: result, request };
  }
  return { message, dispatch, requests, messages, offline: () => { online = false; }, cacheStores };
}

test('worker prepares all document pages and uses the original query for offline RSC navigation fallback', async () => {
  const worker = await harness();
  const preparation = await worker.message('ERP_PREPARE');
  assert.equal(preparation.at(-1)?.done, true);
  for (const route of offlineRoutes) assert.ok(worker.requests.some(url => new URL(url).pathname === route), route);
  assert.equal((await worker.message('ERP_CACHE_STATUS'))[0].ready, true);
  worker.offline();
  const url = '/company/sales/create?invoice=24&source=register&_rsc=flight-token';
  const { request, response } = await worker.dispatch(url, { headers: { RSC: '1' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'text/html; charset=utf-8');
  assert.match(await response.text(), /\/company\/sales\/create/);
  // Fetch fills an empty synthetic response URL list with the intercepted request URL.
  // Next's fetch-server-response then strips only _rsc and performs a full navigation for non-Flight MIME.
  const browserResponseUrl = new URL(response.url || request.url);
  browserResponseUrl.searchParams.delete('_rsc');
  assert.equal(browserResponseUrl.search, '?invoice=24&source=register');
});

test('worker redirects an offline challan edit to the downloaded create route retaining its permanent ID', async () => {
  const worker = await harness(); await worker.message('ERP_PREPARE'); worker.offline();
  const result = await worker.dispatch('/company/delivery-challans/challan-1234/edit', { navigate: true });
  assert.equal(result.response.status, 302);
  assert.equal(result.response.headers.get('Location'), `${origin}/company/delivery-challans/create?edit=challan-1234`);
  const redirected = await worker.dispatch('/company/delivery-challans/create?edit=challan-1234', { navigate: true });
  assert.equal(redirected.response.status, 200);
  assert.match(await redirected.response.text(), /\/company\/delivery-challans\/create/);
});

test('worker saves and reads a challan with no network and broadcasts the persisted change', async () => {
  const worker = await harness(); worker.offline();
  const saved = await worker.dispatch('/api/delivery-challans', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ createOnly: true, requestId: 'challan-worker-test-123', challanDate: '02-12-2026', partyName: 'Customer', itemsJson: '{"items":[]}' }) });
  assert.equal(saved.response.status, 201);
  assert.equal((await saved.response.json()).challanNumber, '2');
  assert.equal(worker.requests.length, 0);
  assert.equal((worker.messages[0] as { type: string }).type, 'ERP_DATA_CHANGED');
  const read = await worker.dispatch('/api/delivery-challans');
  assert.equal((await read.response.json()).length, 1);
});

test('a signed-out phone never returns a cached workspace or cached business data', async () => {
  const worker = await harness({ locked: true }); await worker.message('ERP_PREPARE'); worker.offline();
  const page = await worker.dispatch('/company/sales', { navigate: true });
  assert.equal(page.response.status, 503);
  assert.match(await page.response.text(), /signed out/);
  const records = await worker.dispatch('/api/sales');
  assert.equal(records.response.status, 401);
});

test('a prepared laptop uses cached pages and its own business data without a localhost server', async () => {
  const worker = await harness({ role: 'laptop' });
  await worker.message('ERP_PREPARE');
  worker.offline();
  const before = worker.requests.length;
  const page = await worker.dispatch('/company/sales', { navigate: true });
  assert.equal(page.response.status, 200);
  const saved = await worker.dispatch('/api/delivery-challans', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ createOnly: true, requestId: 'challan-worker-laptop-123', challanDate: '02-12-2026', partyName: 'Customer', itemsJson: '{"items":[]}' }) });
  assert.equal(saved.response.status, 201);
  assert.equal((await saved.response.json()).challanNumber, '1');
  const response = await worker.dispatch('/api/sales');
  assert.deepEqual(await response.response.json(), []);
  assert.equal(worker.requests.length, before);
});

test('an unprepared browser uses the server for sign-in and setup', async () => {
  const worker = await harness({ role: null });
  const response = await worker.dispatch('/api/auth/me');
  assert.equal((await response.response.json()).fromNetwork, true);
  assert.equal(worker.requests.length, 1);
});
