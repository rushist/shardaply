import { NextResponse } from 'next/server';
import { getSession, type SessionPayload } from './auth';
import { requestUrl } from './requestUrl';

type ApiAccess = { session: SessionPayload; response?: never } | { session?: never; response: NextResponse };

/** Check at the data endpoint as well as at Proxy. Never trust a role supplied by a form. */
export async function requireApiAccess(request: Request, { admin = false } = {}): Promise<ApiAccess> {
  const reject = (error: string, status: number): ApiAccess => ({ response: NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } }) });
  try {
    const session = await getSession(request);
    if (!session) return reject('Sign in to access business records.', 401);
    if (admin && session.role !== 'Super Admin') return reject('Administrator access is required.', 403);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origin = request.headers.get('origin');
      if (request.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== requestUrl(request, '/').origin)) {
        return reject('Requests must come from this ERP workspace.', 403);
      }
    }
    return { session };
  } catch {
    return reject('Account access could not be verified. Try again.', 503);
  }
}
