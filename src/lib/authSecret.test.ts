import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { sessionSecret } from './cloudAuth';
import { verifySession } from './auth';

test('local installations persist unique keys and reject the retired shared key', () => {
  const workspace = process.cwd();
  const original = { mode: process.env.ERP_SERVER_MODE, secret: process.env.AUTH_SECRET };
  try {
    process.env.ERP_SERVER_MODE = 'laptop';
    delete process.env.AUTH_SECRET;
    const first = mkdtempSync(path.join(tmpdir(), 'erp-secret-'));
    process.chdir(first);
    const key = sessionSecret();
    assert.equal(key, readFileSync('.erp-auth-secret', 'utf8'));
    assert.equal(key, sessionSecret());
    process.chdir(mkdtempSync(path.join(tmpdir(), 'erp-secret-')));
    assert.notEqual(key, sessionSecret());
    const data = Buffer.from(JSON.stringify({ userId: 'fake', username: 'fake', name: 'Fake', role: 'Super Admin', rememberMe: true, issuedAt: Date.now() })).toString('base64url');
    const signature = createHmac('sha256', 'erp_plywood_secret_salt_key_2026').update(data).digest('base64url');
    assert.equal(verifySession(`${data}.${signature}`), null);
    process.env.AUTH_SECRET = 'weak';
    assert.throws(sessionSecret);
    delete process.env.AUTH_SECRET;
    process.env.ERP_SERVER_MODE = 'cloud';
    assert.throws(sessionSecret);
  } finally {
    process.chdir(workspace);
    if (original.mode === undefined) delete process.env.ERP_SERVER_MODE; else process.env.ERP_SERVER_MODE = original.mode;
    if (original.secret === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = original.secret;
  }
});
