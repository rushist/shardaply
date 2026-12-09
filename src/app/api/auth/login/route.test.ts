import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { POST } from './route';
import prisma from '@/lib/prisma';
import { SESSION_COOKIE_NAME, verifySession } from '@/lib/auth';
import { loginReturnUrl } from '@/lib/loginRedirect';
import { proxy } from '@/proxy';

const require = createRequire(import.meta.url);

test('native and JavaScript login establish usable sessions and return to the requested page', async () => {
  const workspace = process.cwd();
  const fixture = mkdtempSync(path.join(tmpdir(), 'erp-login-'));
  const Database = require('better-sqlite3');
  const fixtureDb = new Database(path.join(fixture, 'dev.db'));
  fixtureDb.exec(readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8'));
  fixtureDb.close();
  process.chdir(fixture);

  try {
    await prisma.user.create({
      data: { username: 'test-operator', password: 'fixture-only-password', name: 'Test Operator', role: 'Operator' },
    });
    const form = new URLSearchParams({
      username: 'test-operator',
      password: 'fixture-only-password',
      rememberMe: 'true',
      returnUrl: '/company/sales/create?fromChallan=4',
    });
    const native = await POST(new NextRequest('http://127.0.0.1:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', host: '127.0.0.1:3000' },
      body: form.toString(),
    }));
    assert.equal(native.status, 303);
    assert.equal(native.headers.get('location'), 'http://127.0.0.1:3000/company/sales/create?fromChallan=4');
    const cookie = native.cookies.get(SESSION_COOKIE_NAME);
    assert.ok(cookie?.value);
    assert.equal(verifySession(cookie.value)?.username, 'test-operator');
    assert.equal(native.headers.get('set-cookie')?.includes('HttpOnly'), true);
    const authenticated = proxy(new NextRequest('http://127.0.0.1:3000/company/dashboard', {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${cookie.value}` },
    }));
    assert.equal(authenticated.headers.get('location'), null);
    const unauthenticated = proxy(new NextRequest('http://127.0.0.1:3000/company/sales/create?fromChallan=4', {
      headers: { host: '127.0.0.1:3000' },
    }));
    const loginDestination = new URL(unauthenticated.headers.get('location')!);
    assert.equal(loginDestination.host, '127.0.0.1:3000');
    assert.equal(loginDestination.searchParams.get('returnUrl'), '/company/sales/create?fromChallan=4');

    const json = await POST(new NextRequest('http://127.0.0.1:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'test-operator', password: 'fixture-only-password', rememberMe: false }),
    }));
    assert.equal(json.status, 200);
    assert.equal((await json.json()).success, true);
    assert.ok(json.cookies.get(SESSION_COOKIE_NAME)?.value);
    assert.equal(json.headers.get('set-cookie')?.includes('Max-Age'), false);

    form.set('password', 'wrong-fixture-password');
    const rejected = await POST(new NextRequest('http://127.0.0.1:3000/api/auth/login', {
      method: 'POST', body: form,
    }));
    assert.equal(rejected.status, 303);
    const rejectionUrl = new URL(rejected.headers.get('location')!);
    assert.equal(rejectionUrl.pathname, '/login');
    assert.equal(rejectionUrl.searchParams.get('error'), 'invalid_credentials');
    assert.equal(rejected.cookies.get(SESSION_COOKIE_NAME), undefined);
    assert.equal(rejectionUrl.searchParams.has('password'), false);
    for (const destination of ['https://example.com', '//example.com', '/login', '/company/../../login']) {
      assert.equal(loginReturnUrl(destination), '/company/dashboard');
    }
    assert.equal(loginReturnUrl('/company/items?search=ply'), '/company/items?search=ply');
  } finally {
    await prisma.$disconnect();
    process.chdir(workspace);
  }
});
