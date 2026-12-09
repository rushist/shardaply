import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { isCloudMode } from '@/lib/cloudAuth';
import { authSessionStore } from './authSessionStore';
import { SESSION_COOKIE_NAME, STANDARD_SESSION_MS, REMEMBERED_SESSION_MS, signSession, verifySession, type SessionPayload } from './sessionToken';

export { SESSION_COOKIE_NAME, STANDARD_SESSION_MS, REMEMBERED_SESSION_MS, signSession, verifySession, type SessionPayload } from './sessionToken';
const tokenHash = (id: string) => crypto.createHash('sha256').update(id).digest('hex');

async function currentAccount(payload: SessionPayload): Promise<{ payload: SessionPayload; credential: string } | null> {
  if (isCloudMode()) {
    if (payload.userId !== 'cloud-owner' || payload.username !== process.env.ERP_CLOUD_USERNAME?.trim() || !process.env.ERP_CLOUD_PASSWORD_HASH) return null;
    return { payload: { ...payload, role: 'Super Admin', name: process.env.ERP_CLOUD_NAME?.trim() || payload.username }, credential: tokenHash(process.env.ERP_CLOUD_PASSWORD_HASH) };
  }
  const { default: prisma } = await import('./prisma');
  const user = await prisma.user.findUnique({ where: { id: payload.userId }, select: { id: true, username: true, name: true, role: true, status: true, password: true } });
  if (!user || user.status !== 'Active') return null;
  return { payload: { ...payload, userId: user.id, username: user.username, name: user.name, role: user.role }, credential: tokenHash(user.password) };
}

export async function createSession(payload: SessionPayload): Promise<string> {
  const issuedAt = Date.now();
  const current = await currentAccount(payload);
  if (!current) throw new Error('An active account is required.');
  const next = { ...current.payload, issuedAt, sessionId: crypto.randomBytes(32).toString('base64url'), expiresAt: issuedAt + (payload.rememberMe ? REMEMBERED_SESSION_MS : STANDARD_SESSION_MS) };
  const token = signSession(next);
  await authSessionStore().create({ token_hash: tokenHash(next.sessionId), user_id: next.userId, credential: current.credential, expires_at: next.expiresAt, last_seen_at: issuedAt });
  return token;
}

export async function revokeSession(request: Request): Promise<void> {
  const session = verifySession(new NextRequest(request.url, { headers: request.headers }).cookies.get(SESSION_COOKIE_NAME)?.value);
  if (session?.sessionId) await authSessionStore().revoke(tokenHash(session.sessionId));
}

// Reads and verifies current session in Server Components and Route Handlers
export async function getSession(request?: Request): Promise<SessionPayload | null> {
  const cookieStore = request ? new NextRequest(request.url, { headers: request.headers }).cookies : await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySession(token);
  if (!session?.sessionId) return null;
  const store = authSessionStore();
  const row = await store.touch(tokenHash(session.sessionId), Date.now(), session.rememberMe ? 7 * 24 * 60 * 60 * 1000 : STANDARD_SESSION_MS);
  if (!row || row.user_id !== session.userId || row.expires_at !== session.expiresAt) return null;
  const current = await currentAccount(session);
  if (!current || current.credential !== row.credential) {
    await store.revoke(tokenHash(session.sessionId));
    return null;
  }
  return current.payload;
}
