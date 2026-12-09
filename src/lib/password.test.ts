import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { hashPassword, isPasswordHash, verifyPassword } from './password';
import { migrateLocalPasswords } from './localPasswords';
import prisma from './prisma';
import { POST as login } from '../app/api/auth/login/route';

test('salted password hashes preserve exact passwords and reject malformed encodings', async () => {
  const password = ' fixture password with spaces ';
  const first = await hashPassword(password);
  assert.notEqual(first, await hashPassword(password));
  assert.ok(isPasswordHash(first));
  assert.ok(await verifyPassword(password, first));
  assert.equal(await verifyPassword(password.trim(), first), false);
  assert.equal(await verifyPassword(password, 'plain text'), false);
  assert.equal(await verifyPassword(password, first.replace('32768', '999999999')), false);
});

test('all local plaintext accounts migrate safely and login never recreates a default administrator', async () => {
  const workspace = process.cwd();
  const fixture = mkdtempSync(path.join(tmpdir(), 'erp-password-'));
  const Database = createRequire(import.meta.url)('better-sqlite3');
  const db = new Database(path.join(fixture, 'dev.db'));
  db.exec(readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8'));
  db.prepare('INSERT INTO User (id,username,password,name,role,status,updatedAt) VALUES (?,?,?,?,?,?,?)').run('operator', 'operator', 'fixture legacy password', 'Operator', 'Billing Operator', 'Active', new Date().toISOString());
  db.prepare('INSERT INTO User (id,username,password,name,role,status,updatedAt) VALUES (?,?,?,?,?,?,?)').run('inactive', 'inactive', 'inactive fixture password', 'Inactive', 'Accountant', 'Inactive', new Date().toISOString());
  db.close();
  process.chdir(fixture);
  try {
    await Promise.all([migrateLocalPasswords(), migrateLocalPasswords()]);
    const users = await prisma.user.findMany();
    assert.ok(users.every(user => isPasswordHash(user.password)));
    assert.ok(await verifyPassword('fixture legacy password', users.find(user => user.id === 'operator')!.password));
    await migrateLocalPasswords();
    assert.deepEqual((await prisma.user.findMany()).map(user => user.password), users.map(user => user.password));
    const response = await login(new NextRequest('http://localhost:3000/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'admin123' }) }));
    assert.equal(response.status, 401);
    assert.equal(await prisma.user.count(), 2);
    await prisma.user.create({ data: { username: 'admin', password: 'admin123', role: 'Super Admin' } });
    const disabledDefault = await login(new NextRequest('http://localhost:3000/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'admin123' }) }));
    assert.equal(disabledDefault.status, 503);
    assert.equal(disabledDefault.headers.get('set-cookie'), null);
  } finally {
    await prisma.$disconnect();
    process.chdir(workspace);
  }
});
