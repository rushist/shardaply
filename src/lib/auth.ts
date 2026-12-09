import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { isCloudMode, sessionSecret } from '@/lib/cloudAuth';
import { authSessionStore } from './authSessionStore';

export const SESSION_COOKIE_NAME = 'erp_session';

export interface SessionPayload {
  userId: string;
  username: string;
  name: string;
  role: string;
  rememberMe: boolean;
  issuedAt: number;
  sessionId?: string;
  expiresAt?: number;
}

export const STANDARD_SESSION_MS = 12 * 60 * 60 * 1000;
export const REMEMBERED_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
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

// Signs session payload using HMAC-SHA256
export function signSession(payload: SessionPayload): string {
  if (!validPayload(payload)) throw new Error('Invalid session payload.');
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', sessionSecret()).update(data).digest('base64url');
  return `${data}.${signature}`;
}

// Verifies session token and returns decoded payload
export function verifySession(token?: string | null): SessionPayload | null {
  if (!token || typeof token !== 'string' || token.length > 4096) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, signature] = parts;
    if (!/^[A-Za-z0-9_-]+$/.test(data) || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return null;
    const expected = crypto.createHmac('sha256', sessionSecret()).update(data).digest();
    const received = Buffer.from(signature, 'base64url');
    if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;
    const json = Buffer.from(data, 'base64url').toString('utf-8');
    const parsed: unknown = JSON.parse(json);
    if (!validPayload(parsed) || typeof parsed.sessionId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(parsed.sessionId) ||
        !Number.isSafeInteger(parsed.expiresAt) || parsed.expiresAt! <= Date.now() || parsed.expiresAt! <= parsed.issuedAt ||
        parsed.expiresAt! > parsed.issuedAt + (parsed.rememberMe ? REMEMBERED_SESSION_MS : STANDARD_SESSION_MS)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function validPayload(value: unknown): value is SessionPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const payload = value as Partial<SessionPayload>;
  for (const key of ['userId', 'username', 'name', 'role'] as const) {
    if (typeof payload[key] !== 'string' || !payload[key].trim() || payload[key].length > 200) return false;
  }
  return typeof payload.rememberMe === 'boolean' && Number.isSafeInteger(payload.issuedAt) &&
    payload.issuedAt! > 0 && payload.issuedAt! <= Date.now() + 300_000;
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
