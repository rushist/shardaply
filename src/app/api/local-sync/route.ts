import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import { syncTables, type SyncTable } from '@/lib/sync/protocol';
import { getLocalSyncStatus, resolveLocalConflict } from '@/lib/localSync/replica';
import { syncLocalDatabase } from '@/lib/localSync/client';

export async function GET(request: NextRequest) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try { return NextResponse.json(getLocalSyncStatus(), { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return NextResponse.json({ error: 'The local sync status could not be read.' }, { status: 500 }); }
}

export async function POST(request: NextRequest) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    const body = await request.json();
    if (body?.action === 'sync') return NextResponse.json(await syncLocalDatabase());
    if (body?.action === 'resolve' && syncTables.includes(body.table) && typeof body.id === 'string' && ['local', 'cloud'].includes(body.choice)) {
      return NextResponse.json(resolveLocalConflict(body.table as SyncTable, body.id, body.choice));
    }
    return NextResponse.json({ error: 'Choose a valid sync action.' }, { status: 400 });
  } catch { return NextResponse.json({ error: 'The sync action could not complete. Your local records have been kept.' }, { status: 409 }); }
}
