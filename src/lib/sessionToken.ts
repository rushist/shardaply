import crypto from 'node:crypto';
import { sessionSecret } from './cloudAuth';

// Proxy must not import the database-backed session store or its native SQLite driver.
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

export function signSession(payload: SessionPayload): string {
  if (!validPayload(payload)) throw new Error('Invalid session payload.');
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', sessionSecret()).update(data).digest('base64url');
  return `${data}.${signature}`;
}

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
