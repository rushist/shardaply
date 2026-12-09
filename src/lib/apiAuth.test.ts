import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { createSession, type SessionPayload } from './auth';
import { requireApiAccess } from './apiAuth';
import { GET as getUnits, POST as postUnit } from '../app/api/units/route';
import { POST as postUser } from '../app/api/users/route';
import prisma from './prisma';
import { isPasswordHash } from './password';

test('business APIs reject anonymous callers before reading params, payloads or business records', async () => {
  const root = path.join(process.cwd(), 'src/app/api');
  const routes = readdirSync(root, { recursive: true }).filter((file): file is string => typeof file === 'string' && file.endsWith('route.ts'));
  let checked = 0;
  for (const file of routes) {
    if (/^(auth[\\/]|sync[\\/])/.test(file)) continue;
    const handlers = await import(pathToFileURL(path.join(root, file)).href);
    for (const method of ['GET', 'POST', 'PATCH', 'PUT', 'DELETE']) {
      if (typeof handlers[method] !== 'function') continue;
      const response = await handlers[method](new NextRequest('http://localhost:3000/api/audit', { method }), { params: Promise.resolve({ id: 'does-not-exist' }) });
      assert.equal(response.status, 401, `${file} ${method} must require login`);
      checked++;
    }
  }
  assert.ok(checked >= 55);
});

test('API guards use active accounts and current administrator roles, with origin checks for changes', async () => {
  const workspace = process.cwd();
  const fixture = mkdtempSync(path.join(tmpdir(), 'erp-api-access-'));
  const Database = createRequire(import.meta.url)('better-sqlite3');
  const db = new Database(path.join(fixture, 'dev.db'));
  db.exec(readFileSync(path.join(workspace, 'prisma/schema.sql'), 'utf8'));
  db.prepare('INSERT INTO User (id,username,password,name,role,status,updatedAt) VALUES (?,?,?,?,?,?,?)').run('operator', 'operator', 'fixture-only', 'Operator', 'Billing Operator', 'Active', new Date().toISOString());
  db.prepare('INSERT INTO User (id,username,password,name,role,status,updatedAt) VALUES (?,?,?,?,?,?,?)').run('admin', 'administrator', 'fixture-only', 'Owner', 'Super Admin', 'Active', new Date().toISOString());
  db.prepare('INSERT INTO User (id,username,password,name,role,status,updatedAt) VALUES (?,?,?,?,?,?,?)').run('inactive', 'inactive', 'fixture-only', 'Inactive', 'Super Admin', 'Inactive', new Date().toISOString());
  db.close();
  const original = process.env.ERP_SERVER_MODE;
  process.env.ERP_SERVER_MODE = 'laptop';
  process.chdir(fixture);
  const request = async (userId: string, method = 'GET', role = 'Super Admin', origin?: string) => {
    const payload: SessionPayload = { userId, username: userId, name: 'Fixture', role, rememberMe: false, issuedAt: Date.now() };
    return new NextRequest('http://localhost:3000/api/units', { method, headers: { cookie: `erp_session=${await createSession(payload)}`, ...(origin ? { origin } : {}) } });
  };
  try {
    assert.equal((await getUnits(await request('operator'))).status, 200);
    assert.equal((await requireApiAccess(await request('operator'), { admin: true })).response?.status, 403);
    assert.equal((await requireApiAccess(await request('admin', 'GET', 'Billing Operator'), { admin: true })).session?.role, 'Super Admin');
    await assert.rejects(request('inactive'));
    await assert.rejects(request('missing'));
    assert.equal((await postUser(await request('operator', 'POST'))).status, 403);
    assert.equal((await postUnit(await request('operator', 'POST', 'Billing Operator', 'https://other.example'))).status, 403);
    assert.ok((await requireApiAccess(await request('operator', 'POST', 'Billing Operator', 'http://localhost:3000'))).session);
    assert.equal(await prisma.unitOfMeasurement.count(), 0);
    const adminRequest = await request('admin', 'POST');
    const created = await postUser(new NextRequest('http://localhost:3000/api/users', {
      method: 'POST', headers: { cookie: adminRequest.headers.get('cookie')!, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'new-operator', password: 'fixture-password-long-enough', role: 'Billing Operator' }),
    }));
    assert.equal(created.status, 201);
    const body = await created.json();
    assert.equal(Object.hasOwn(body, 'password'), false);
    assert.ok(isPasswordHash((await prisma.user.findUniqueOrThrow({ where: { id: body.id } })).password));
  } finally {
    await prisma.$disconnect();
    process.chdir(workspace);
    if (original === undefined) delete process.env.ERP_SERVER_MODE; else process.env.ERP_SERVER_MODE = original;
  }
});
