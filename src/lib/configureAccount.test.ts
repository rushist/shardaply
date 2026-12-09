import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { verifyPassword } from './password';

test('local setup and explicit recovery accept stdin secrets and never print them', async () => {
  const workspace = process.cwd();
  const directory = mkdtempSync(path.join(tmpdir(), 'erp-account-cli-'));
  const require = createRequire(import.meta.url);
  const Database = require('better-sqlite3');
  const db = new Database(path.join(directory, 'dev.db'));
  db.exec(readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8'));
  const configure = (password: string, reset = false) => spawnSync(process.execPath, [
    '--import', pathToFileURL(require.resolve('tsx')).href, path.join(workspace, 'scripts/configure-account.ts'), 'fixture-owner', ...(reset ? ['reset'] : []),
  ], { cwd: directory, input: `${password}\n`, encoding: 'utf8', env: { ...process.env, ERP_SERVER_MODE: 'laptop', TSX_TSCONFIG_PATH: path.join(workspace, 'tsconfig.json') } });
  try {
    const first = configure('fixture-only-password-one');
    assert.equal(first.status, 0, first.stderr);
    assert.equal(first.stdout.includes('fixture-only-password-one'), false);
    const user = db.prepare('SELECT id, password, role FROM User WHERE username=?').get('fixture-owner');
    assert.equal(user.role, 'Super Admin');
    assert.ok(await verifyPassword('fixture-only-password-one', user.password));
    assert.notEqual(configure('fixture-only-password-two').status, 0);
    const reset = configure('fixture-only-password-two', true);
    assert.equal(reset.status, 0, reset.stderr);
    const updated = db.prepare('SELECT id, password FROM User WHERE username=?').get('fixture-owner');
    assert.equal(user.id, updated.id);
    assert.ok(await verifyPassword('fixture-only-password-two', updated.password));
  } finally { db.close(); }
});
