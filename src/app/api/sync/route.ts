import { getSession } from '@/lib/auth';
import { requestUrl } from '@/lib/requestUrl';
import { allowedSyncOrigin, matchesSyncToken, readSyncBody, syncHeaders } from '@/lib/sync/http';
import { SyncValidationError } from '@/lib/sync/records';
import { getSyncStore } from '@/lib/sync/server';
import { SyncConflictError } from '@/lib/sync/store';

function context(request: Request) {
  const origin = request.headers.get('origin');
  const ownOrigin = requestUrl(request, '/').origin;
  return { origin, ownOrigin, headers: syncHeaders(origin, ownOrigin) };
}

async function authenticated(request: Request, ownOrigin: string) {
  const authorization = request.headers.get('authorization');
  if (authorization) return matchesSyncToken(authorization, process.env.ERP_SYNC_TOKEN);
  // A paired phone uses the web app's HttpOnly session; the cloud token stays on the laptop server.
  if (request.method !== 'GET' && request.headers.get('origin') !== ownOrigin) return false;
  return Boolean(await getSession(request));
}

function failure(error: unknown, headers: Headers): Response {
  if (error instanceof SyncValidationError) return Response.json({ error: error.message }, { status: 400, headers });
  if (error instanceof SyncConflictError) return Response.json({ error: error.message }, { status: 409, headers });
  return Response.json({ error: 'Cloud sync is temporarily unavailable. Your local changes are still saved; sync will retry.' }, { status: 503, headers });
}

export async function GET(request: Request) {
  const { origin, ownOrigin, headers } = context(request);
  if (!allowedSyncOrigin(origin, ownOrigin)) return Response.json({ error: 'Origin is not allowed.' }, { status: 403, headers });
  try {
    if (!await authenticated(request, ownOrigin)) return Response.json({ error: 'Sign in before pairing or syncing this device.' }, { status: 401, headers });
    const store = getSyncStore();
    if (!store) return Response.json({ configured: false, hasRecords: false, devices: [] }, { headers });
    return Response.json({ configured: true, ...await store.status() }, { headers });
  } catch (error) {
    return failure(error, headers);
  }
}

export async function POST(request: Request) {
  const { origin, ownOrigin, headers } = context(request);
  if (!allowedSyncOrigin(origin, ownOrigin)) return Response.json({ error: 'Origin is not allowed.' }, { status: 403, headers });
  try {
    if (!await authenticated(request, ownOrigin)) return Response.json({ error: 'Sign in before pairing or syncing this device.' }, { status: 401, headers });
    const store = getSyncStore();
    if (!store) return Response.json({ error: 'Cloud sync is not configured. Set ERP_SYNC_DATABASE_URL on the cloud server.' }, { status: 503, headers });
    return Response.json(await store.exchange(await readSyncBody(request)), { headers });
  } catch (error) {
    return failure(error, headers);
  }
}

export async function OPTIONS(request: Request) {
  const { origin, ownOrigin, headers } = context(request);
  if (!allowedSyncOrigin(origin, ownOrigin)) return new Response(null, { status: 403, headers });
  return new Response(null, { status: 204, headers });
}
