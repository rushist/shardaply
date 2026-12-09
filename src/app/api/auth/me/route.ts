import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';

export async function GET(request: Request) {
  let session;
  try { session = await getSession(request); }
  catch { return NextResponse.json({ error: 'Sign-in status is temporarily unavailable. Try again when connected.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  return NextResponse.json({
    authenticated: true,
    user: {
      userId: session.userId,
      username: session.username,
      name: session.name,
      role: session.role,
      rememberMe: session.rememberMe,
    },
  });
}
