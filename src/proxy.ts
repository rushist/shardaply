import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifySession, SESSION_COOKIE_NAME } from '@/lib/sessionToken';
import { loginReturnUrl } from '@/lib/loginRedirect';
import { requestUrl } from '@/lib/requestUrl';

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Cloud business data is accessed through authenticated sync and each paired browser's local store.
  if (process.env.ERP_SERVER_MODE === 'cloud' && pathname.startsWith('/api/') && !/^\/api\/(auth|sync)(\/|$)/.test(pathname)) {
    return NextResponse.json({ error: 'Set up this device in Offline & automatic sync before using the cloud workspace.' }, { status: 409 });
  }
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySession(token);

  if (pathname.startsWith('/api/') && !session &&
      !['/api/auth/login', '/api/auth/logout', '/api/sync'].includes(pathname.replace(/\/$/, ''))) {
    return NextResponse.json({ error: 'Sign in to access this API.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  // If visiting /login:
  if (pathname === '/login') {
    if (session) {
      return NextResponse.redirect(requestUrl(request, loginReturnUrl(request.nextUrl.searchParams.get('returnUrl'))));
    }
    return NextResponse.next();
  }

  // If visiting root /:
  if (pathname === '/') {
    if (session) {
      return NextResponse.redirect(requestUrl(request, '/company/dashboard'));
    } else {
      return NextResponse.redirect(requestUrl(request, '/login'));
    }
  }

  // If visiting protected /company routes:
  if (pathname.startsWith('/company')) {
    if (!session) {
      const loginUrl = requestUrl(request, '/login');
      loginUrl.searchParams.set('returnUrl', pathname + request.nextUrl.search);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

// Specify matcher to intercept root, login, and company paths
export const config = {
  matcher: ['/', '/login', '/company/:path*', '/api/:path*'],
};
