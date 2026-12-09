/// <reference lib="webworker" />
import { offlineFetch } from './lib/offline';
import { getOfflineStatus } from './lib/offline/database';
import { offlineRoutes, offlineDocumentPath, isBusinessMutation } from './lib/pwaRoutes';

declare const __ERP_ASSETS__: string[];
declare const __ERP_VERSION__: string;
const worker = globalThis as unknown as ServiceWorkerGlobalScope;
const CACHE = `erp-offline-${__ERP_VERSION__}`;

function offlinePage(message: string) {
  return new Response(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ERP offline</title><body style="font:16px system-ui;padding:32px;max-width:540px;margin:auto"><h1>Shri Sharda Traders</h1><p>${message}</p><p>Your saved records and pending changes remain on this device.</p><a href="/company/dashboard">Open workspace</a> · <a href="/login">Sign in online</a></body></html>`, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

async function broadcast(type: string) {
  for (const client of await worker.clients.matchAll({ type: 'window' })) client.postMessage({ type });
}

async function cachedResponse(path: string, document = false) {
  const names = [CACHE, ...(await caches.keys()).filter(name => name.startsWith('erp-offline-') && name !== CACHE).reverse()];
  for (const name of names) {
    const cache = await caches.open(name);
    // An interrupted app update must keep using the last completely downloaded workspace.
    if (document && !await cache.match('/__erp_ready__')) continue;
    const found = await cache.match(path);
    if (found) return found;
  }
}

async function cacheAsset(url: string, cache: Cache) {
  const target = new URL(url, worker.location.origin);
  if (target.origin !== worker.location.origin || !/^\/(_next\/static\/|erp-\d+\.png$)/.test(target.pathname)) return;
  if (await cache.match(target.href)) return;
  const response = await fetch(target, { credentials: 'same-origin', cache: 'reload' });
  if (!response.ok) throw new Error(`Could not download ${target.pathname}.`);
  await cache.put(target.href, response.clone());
  if (target.pathname.endsWith('.css')) {
    const css = await response.text();
    for (const match of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      const font = new URL(match[1], target).href;
      await cacheAsset(font, cache);
    }
  }
}

async function prepare(port: MessagePort) {
  try {
    const cache = await caches.open(CACHE);
    const routes = [...offlineRoutes];
    let done = 0;
    for (const route of routes) {
      const response = await fetch(route, { credentials: 'same-origin', cache: 'reload', headers: { Accept: 'text/html', 'X-ERP-Prepare': '1' } });
      if (!response.ok || response.redirected || !response.headers.get('Content-Type')?.includes('text/html')) {
        throw new Error('Sign in online before downloading the workspace.');
      }
      const html = await response.text();
      await cache.put(route, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
      // Next emits route chunks both in script tags and in its streamed module references.
      const dependencies = new Set([...html.matchAll(/\/_next\/static\/[a-zA-Z0-9_@~./%+?=&-]+/g)].map(match => match[0]));
      for (const asset of dependencies) await cacheAsset(asset, cache);
      port.postMessage({ progress: ++done, total: routes.length + __ERP_ASSETS__.length });
    }
    for (const asset of __ERP_ASSETS__) {
      await cacheAsset(asset, cache);
      port.postMessage({ progress: ++done, total: routes.length + __ERP_ASSETS__.length });
    }
    await cacheAsset('/erp-192.png', cache);
    await cacheAsset('/erp-512.png', cache);
    await cache.put('/__erp_ready__', new Response(__ERP_VERSION__));
    port.postMessage({ done: true, version: __ERP_VERSION__ });
  } catch (error) { port.postMessage({ error: error instanceof Error ? error.message : 'Workspace download failed.' }); }
}

worker.addEventListener('install', event => { event.waitUntil(worker.skipWaiting()); });
worker.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const previous = (await caches.keys()).filter(key => key.startsWith('erp-offline-') && key !== CACHE);
    // Keep one older bundle for tabs already open during an update.
    for (const key of previous.slice(0, -1)) await caches.delete(key);
    await worker.clients.claim();
  })());
});
worker.addEventListener('message', event => {
  if (event.data?.type === 'ERP_PREPARE' && event.ports[0]) event.waitUntil(prepare(event.ports[0]));
  if (event.data?.type === 'ERP_CACHE_STATUS' && event.ports[0]) event.waitUntil((async () => {
    event.ports[0].postMessage({ ready: Boolean(await (await caches.open(CACHE)).match('/__erp_ready__')), version: __ERP_VERSION__ });
  })());
});

worker.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== worker.location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    event.respondWith((async () => {
      const response = await offlineFetch(request, undefined, fetch.bind(globalThis));
      if (response.ok && isBusinessMutation(url, request.method)) event.waitUntil(broadcast('ERP_DATA_CHANGED'));
      return response;
    })());
    return;
  }
  if (request.method !== 'GET') return;
  if (url.pathname.startsWith('/_next/static/') || /^\/erp-\d+\.png$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cachedResponse(request.url);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })());
    return;
  }
  if (request.mode === 'navigate' || request.headers.has('RSC')) {
    event.respondWith((async () => {
      const state = await getOfflineStatus().catch(() => null);
      const prepared = Boolean(state?.role && state.ready);
      if (prepared && state && (url.pathname.startsWith('/company') || url.pathname === '/')) {
        if (state.locked) {
          try { return await fetch(request); } catch { return offlinePage('This device is signed out. Connect to the internet to sign in again.'); }
        }
        const path = offlineDocumentPath(url);
        if (path !== url.pathname && !request.headers.has('RSC')) return Response.redirect(new URL(path, url.origin), 302);
        const cached = await cachedResponse(path.split('?')[0], true);
        if (cached) return new Response(await cached.arrayBuffer(), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        try { return await fetch(request); } catch { return offlinePage('This page has not been downloaded. Open Offline & sync settings while connected to prepare it.'); }
      }
      try { return await fetch(request); } catch { return offlinePage('Connect to the internet to sign in and prepare this device for offline use.'); }
    })());
  }
});
