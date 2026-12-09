import { NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, revokeSession } from '@/lib/auth';

export async function POST(request: Request) {
  try { await revokeSession(request); }
  catch { return NextResponse.json({ success: false, error: 'Sign-out could not be completed. Retry when connected.' }, { status: 503, headers: { 'X-ERP-Logout-Pending': '1', 'Cache-Control': 'no-store' } }); }
  const response = NextResponse.json({
    success: true,
    message: 'Logged out successfully',
  });

  // Expire and clear the session cookie
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  });

  return response;
}
