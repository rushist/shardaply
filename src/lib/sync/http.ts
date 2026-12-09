import { timingSafeEqual } from 'node:crypto';
import { MAX_SYNC_BYTES } from './protocol';
import { SyncValidationError } from './records';

export function matchesSyncToken(authorization: string | null, configuredToken: string | undefined): boolean {
  if (!configuredToken || !authorization?.startsWith('Bearer ')) return false;
  const actual = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(configuredToken);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function allowedSyncOrigin(origin: string | null, ownOrigin: string): boolean {
  if (!origin || origin === ownOrigin) return true;
  return (process.env.ERP_SYNC_ALLOWED_ORIGINS || '').split(',').map((entry) => entry.trim()).includes(origin);
}

export function syncHeaders(origin: string | null, ownOrigin: string): Headers {
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
  if (origin && origin !== ownOrigin && allowedSyncOrigin(origin, ownOrigin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  }
  return headers;
}

/** Bound the stream even if the caller omits or lies about Content-Length. */
export async function readSyncBody(request: Request): Promise<unknown> {
  const length = request.headers.get('content-length');
  if (length && Number(length) > MAX_SYNC_BYTES) throw new SyncValidationError('The synchronization batch is too large.');
  if (!request.body) throw new SyncValidationError('A synchronization request body is required.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let body = '';
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > MAX_SYNC_BYTES) {
        await reader.cancel();
        throw new SyncValidationError('The synchronization batch is too large.');
      }
      body += decoder.decode(next.value, { stream: true });
    }
    body += decoder.decode();
    return JSON.parse(body);
  } catch (error) {
    if (error instanceof SyncValidationError) throw error;
    throw new SyncValidationError('The synchronization request must contain valid JSON.');
  } finally {
    reader.releaseLock();
  }
}
