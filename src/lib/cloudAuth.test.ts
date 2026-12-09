import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import type { Pool } from 'pg';
import { getSyncStore } from './sync/server';
import { NextRequest } from 'next/server';
import { POST } from '../app/api/auth/login/route';
import { SESSION_COOKIE_NAME, signSession, verifySession, type SessionPayload } from './auth';
import { authenticateCloudUser, CloudAuthConfigurationError, hashCloudPassword } from './cloudAuth';

const variables = ['ERP_SERVER_MODE', 'ERP_CLOUD_USERNAME', 'ERP_CLOUD_PASSWORD_HASH', 'ERP_CLOUD_NAME', 'AUTH_SECRET', 'ERP_SYNC_DATABASE_URL'] as const;

test('cloud sign-in uses an explicit scrypt account and validated signed sessions without SQLite', async (t) => {
  const original = Object.fromEntries(variables.map((name) => [name, process.env[name]]));
  const originalDirectory = process.cwd();
  const fixture = mkdtempSync(path.join(tmpdir(), 'erp-cloud-auth-'));
  const secret = 'fixture-only-auth-secret-at-least-32-characters';
  const password = 'fixture password with spaces ';
  const database = new PGlite();
  const cloudGlobal = globalThis as typeof globalThis & { erpCloudSync?: { url: string; pool: Pool; store: ReturnType<typeof getSyncStore> } };
  const previousCache = cloudGlobal.erpCloudSync;
  try {
    process.env.ERP_SERVER_MODE = 'cloud';
    process.env.AUTH_SECRET = secret;
    process.env.ERP_CLOUD_USERNAME = 'fixture-owner';
    process.env.ERP_CLOUD_PASSWORD_HASH = await hashCloudPassword(password);
    process.env.ERP_SYNC_DATABASE_URL = 'postgresql://fixture.test/auth';
    cloudGlobal.erpCloudSync = { url: process.env.ERP_SYNC_DATABASE_URL, store: null, pool: {
      async connect() { return { query: (sql: string, parameters?: unknown[]) => database.query(sql, parameters), release() {} }; },
    } as unknown as Pool };
    delete process.env.ERP_CLOUD_NAME;
    process.chdir(fixture);

    await t.test('cloud account accepts its configured password and refuses default administrator credentials', async () => {
      const owner = await authenticateCloudUser('fixture-owner', password);
      assert.equal(owner?.username, 'fixture-owner');
      assert.equal(await authenticateCloudUser('fixture-owner', password.trim()), null);
      assert.equal(await authenticateCloudUser('admin', 'admin123'), null);
      assert.deepEqual(readdirSync(fixture), []);
    });

    await t.test('cloud configuration fails closed instead of creating a SQLite account', async () => {
      const encoded = process.env.ERP_CLOUD_PASSWORD_HASH;
      delete process.env.ERP_CLOUD_PASSWORD_HASH;
      await assert.rejects(authenticateCloudUser('admin', 'admin123'), CloudAuthConfigurationError);
      const missing = await POST(new NextRequest('https://erp.example.test/api/auth/login', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'admin123' }),
      }));
      assert.equal(missing.status, 503);
      assert.equal(missing.cookies.get(SESSION_COOKIE_NAME), undefined);
      process.env.ERP_CLOUD_PASSWORD_HASH = encoded;
      process.env.AUTH_SECRET = 'too-short';
      await assert.rejects(authenticateCloudUser('fixture-owner', password), CloudAuthConfigurationError);
      process.env.AUTH_SECRET = secret;
      assert.deepEqual(readdirSync(fixture), []);
    });

    await t.test('HTTPS login sets a secure HttpOnly cookie and preserves the requested destination', async () => {
      const response = await POST(new NextRequest('https://erp.example.test/api/auth/login', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'fixture-owner', password, rememberMe: true }),
      }));
      assert.equal(response.status, 200);
      const cookie = response.cookies.get(SESSION_COOKIE_NAME);
      assert.ok(cookie?.value);
      assert.equal(verifySession(cookie.value)?.userId, 'cloud-owner');
      assert.match(response.headers.get('set-cookie')!, /Secure/);
      assert.match(response.headers.get('set-cookie')!, /HttpOnly/);
      assert.equal(JSON.stringify(await response.json()).includes('password'), false);
      const form = await POST(new NextRequest('https://erp.example.test/api/auth/login', {
        method: 'POST', headers: { host: 'erp.example.test', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ username: 'fixture-owner', password, returnUrl: '/company/settings/offline' }),
      }));
      assert.equal(form.status, 303);
      assert.equal(form.headers.get('location'), 'https://erp.example.test/company/settings/offline');
      assert.deepEqual(readdirSync(fixture), []);
    });

    await t.test('session verification rejects forged signatures and malformed signed payloads', () => {
      const payload: SessionPayload = { userId: 'cloud-owner', username: 'fixture-owner', name: 'Fixture owner', role: 'Super Admin', rememberMe: true, issuedAt: Date.now(), sessionId: 'A'.repeat(43), expiresAt: Date.now() + 60_000 };
      const token = signSession(payload);
      assert.deepEqual(verifySession(token), payload);
      assert.equal(verifySession(`${token}.extra`), null);
      assert.equal(verifySession(`${token.split('.')[0]}.${'A'.repeat(43)}`), null);
      for (const invalid of [{ ...payload, userId: '' }, { ...payload, rememberMe: 'true' }, { ...payload, issuedAt: Date.now() + 600_000 }, ['array'], null]) {
        const encoded = Buffer.from(JSON.stringify(invalid)).toString('base64url');
        const signature = createHmac('sha256', secret).update(encoded).digest('base64url');
        assert.equal(verifySession(`${encoded}.${signature}`), null);
      }
      delete process.env.AUTH_SECRET;
      assert.equal(verifySession(token), null);
      process.env.AUTH_SECRET = secret;
    });

    await t.test('the helper hashes a stdin password without printing the plaintext', async () => {
      const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/hash-password.ts'], {
        cwd: originalDirectory, input: password, encoding: 'utf8',
        env: { ...process.env, ERP_PASSWORD_TO_HASH: undefined },
      });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout.trim(), /^scrypt\$32768\$8\$3\$/);
      assert.equal(result.stdout.includes(password), false);
      process.env.ERP_CLOUD_PASSWORD_HASH = result.stdout.trim();
      assert.ok(await authenticateCloudUser('fixture-owner', password));
    });
  } finally {
    process.chdir(originalDirectory);
    cloudGlobal.erpCloudSync = previousCache;
    await database.close();
    for (const name of variables) {
      if (original[name] === undefined) delete process.env[name];
      else process.env[name] = original[name];
    }
  }
});
