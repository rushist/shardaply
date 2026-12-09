import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { NextRequest } from 'next/server';
import test from 'node:test';
import { proxy } from './proxy';
import { SESSION_COOKIE_NAME, signSession } from './lib/sessionToken';

test('proxy dependencies exclude database stores and native clients required only by route handlers', async () => {
  const bundle = await build({
    entryPoints: ['src/proxy.ts'], bundle: true, platform: 'node', format: 'esm',
    external: ['next/*', '@prisma/*', 'better-sqlite3', 'pg'],
    write: false, metafile: true, logLevel: 'silent',
  });
  const inputs = Object.keys(bundle.metafile!.inputs).map(name => name.replaceAll('\\', '/'));
  assert.ok(inputs.some(name => name.endsWith('/sessionToken.ts')));
  assert.deepEqual(inputs.filter(name => /\/(?:auth|authSessionStore|prisma)\.ts$|\/sync\/server\.ts$|\/generated\/prisma\//.test(name)), []);
  const imports = Object.values(bundle.metafile!.outputs).flatMap(output => output.imports.map(entry => entry.path));
  assert.deepEqual(imports.filter(name => /^(?:pg|better-sqlite3|@prisma)(?:\/|$)|\.node$/.test(name)), []);
});

test('cloud proxy keeps signature checks, protected redirects and API authentication', () => {
  const previous = { mode: process.env.ERP_SERVER_MODE, secret: process.env.AUTH_SECRET };
  process.env.ERP_SERVER_MODE = 'cloud';
  process.env.AUTH_SECRET = 'proxy-test-fixture-secret-'.repeat(3);
  const request = (pathname: string, token?: string) => new NextRequest(`https://erp.fixture.test${pathname}`, {
    headers: token ? { cookie: `${SESSION_COOKIE_NAME}=${token}` } : undefined,
  });
  try {
    const login = proxy(request('/company/sales?edit=1'));
    assert.equal(login.status, 307);
    assert.equal(login.headers.get('location'), 'https://erp.fixture.test/login?returnUrl=%2Fcompany%2Fsales%3Fedit%3D1');
    assert.equal(proxy(request('/api/auth/me')).status, 401);
    assert.equal(proxy(request('/api/sales')).status, 409);

    const issuedAt = Date.now();
    const token = signSession({
      userId: 'fixture-owner', username: 'fixture', name: 'Fixture', role: 'Super Admin',
      rememberMe: false, issuedAt, sessionId: 'A'.repeat(43), expiresAt: issuedAt + 60_000,
    });
    assert.equal(proxy(request('/company/sales', token)).headers.get('x-middleware-next'), '1');
    assert.equal(proxy(request('/api/auth/me', token)).headers.get('x-middleware-next'), '1');
    assert.equal(proxy(request('/login?returnUrl=%2Fcompany%2Fsales', token)).headers.get('location'), 'https://erp.fixture.test/company/sales');

    const forged = `${token.split('.')[0]}.${'B'.repeat(43)}`;
    assert.equal(proxy(request('/api/auth/me', forged)).status, 401);
    assert.equal(proxy(request('/company/sales', forged)).status, 307);
  } finally {
    if (previous.mode === undefined) delete process.env.ERP_SERVER_MODE; else process.env.ERP_SERVER_MODE = previous.mode;
    if (previous.secret === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = previous.secret;
  }
});
