import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import { getLocalSnapshot } from '@/lib/localSync/replica';

export async function GET(request: NextRequest) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  const session = access.session;
  try {
    return NextResponse.json({ ...getLocalSnapshot(), user: { userId: session.userId, username: session.username, name: session.name, role: session.role } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'The local business records could not be prepared for offline use.' }, { status: 500 }); }
}
