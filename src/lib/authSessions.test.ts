import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { createSession, getSession, signSession, verifySession } from './auth';
import { POST as logout } from '../app/api/auth/logout/route';
import { postgresAuthSessions } from './authSessionStore';
import type { SyncDatabase } from './sync/store';
import prisma from './prisma';

test('local sessions expire, revoke on logout, and invalidate after password or account changes', async () => {
  const workspace = process.cwd();
  const fixture = mkdtempSync(path.join(tmpdir(), 'erp-sessions-'));
  const Database = createRequire(import.meta.url)('better-sqlite3');
  const db = new Database(path.join(fixture, 'dev.db'));
  db.exec(readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8'));
  db.prepare('INSERT INTO User (id,username,password,name,role,status,updatedAt) VALUES (?,?,?,?,?,?,?)').run('user', 'fixture', 'fixture-only', 'Fixture', 'Super Admin', 'Active', new Date().toISOString());
  db.close();
  process.chdir(fixture);
  const payload = { userId: 'user', username: 'fixture', name: 'Fixture', role: 'Super Admin', rememberMe: true, issuedAt: Date.now() };
  const request = (token: string) => new Request('http://localhost:3000/api/auth/me', { headers: { cookie: `erp_session=${token}` } });
  try {
    const token = await createSession(payload);
    assert.ok(await getSession(request(token)));
    assert.equal((await logout(request(token))).status, 200);
    assert.equal(await getSession(request(token)), null);
    const next = await createSession(payload);
    await prisma.user.update({ where: { id: 'user' }, data: { password: 'changed-fixture-password' } });
    assert.equal(await getSession(request(next)), null);
    const deactivated = await createSession(payload);
    await prisma.user.update({ where: { id: 'user' }, data: { status: 'Inactive' } });
    assert.equal(await getSession(request(deactivated)), null);
    const parsed = verifySession(next)!;
    assert.equal(verifySession(signSession({ ...parsed, issuedAt: 1, expiresAt: 60_000 })), null);
    assert.equal(verifySession(signSession(payload)), null);
  } finally { await prisma.$disconnect(); process.chdir(workspace); }
});

test('PostgreSQL session persistence supports concurrent instances, idle expiry and revocation', async () => {
  const pg = new PGlite();
  const database: SyncDatabase = { transaction: callback => pg.transaction(tx => callback({
    async query<Row>(sql: string, parameters?: unknown[]) { const result = await tx.query(sql, parameters); return { rows: result.rows as Row[] }; },
  })) };
  const first = postgresAuthSessions(database);
  const second = postgresAuthSessions(database);
  const now = Date.now();
  try {
    const row = { token_hash: 'fixture-token-hash', user_id: 'owner', credential: 'fixture-credential-hash', expires_at: now + 60_000, last_seen_at: now };
    await first.create(row);
    assert.equal((await second.touch(row.token_hash, now + 1, 5000))?.user_id, 'owner');
    assert.equal(await second.touch(row.token_hash, now + 10_000, 5000), null);
    assert.equal(await second.touch(row.token_hash, now + 60_001, 90_000), null);
    await first.revoke(row.token_hash);
    assert.equal(await second.touch(row.token_hash, now + 2, 5000), null);
  } finally { await pg.close(); }
});
