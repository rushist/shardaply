import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import { GET, OPTIONS, POST } from '../../app/api/sync/route';
import { allowedSyncOrigin, matchesSyncToken, readSyncBody, syncHeaders } from './http';
import { MAX_SYNC_BYTES } from './protocol';
import { SyncValidationError } from './records';
import { postgresSyncDatabase } from './server';

test('sync HTTP transport authenticates tokens, limits origins and bounds uploaded bytes', async (t) => {
  const original = { token: process.env.ERP_SYNC_TOKEN, origins: process.env.ERP_SYNC_ALLOWED_ORIGINS, database: process.env.ERP_SYNC_DATABASE_URL };
  const token = 'fixture-only-sync-token';
  try {
    process.env.ERP_SYNC_TOKEN = token;
    process.env.ERP_SYNC_ALLOWED_ORIGINS = 'http://localhost:3000, http://127.0.0.1:3000';
    delete process.env.ERP_SYNC_DATABASE_URL;
    await t.test('Bearer authentication rejects absent or incorrect secrets', () => {
      assert.equal(matchesSyncToken(`Bearer ${token}`, token), true);
      assert.equal(matchesSyncToken(`Bearer ${token}x`, token), false);
      assert.equal(matchesSyncToken('Bearer incorrect-value', token), false);
      assert.equal(matchesSyncToken(`Basic ${token}`, token), false);
      assert.equal(matchesSyncToken(null, token), false);
      assert.equal(matchesSyncToken(`Bearer ${token}`, undefined), false);
    });
    await t.test('cross-origin access is restricted to the exact configured origins', async () => {
      assert.equal(allowedSyncOrigin(null, 'https://erp.example.test'), true);
      assert.equal(allowedSyncOrigin('https://erp.example.test', 'https://erp.example.test'), true);
      assert.equal(allowedSyncOrigin('http://localhost:3000', 'https://erp.example.test'), true);
      assert.equal(allowedSyncOrigin('http://localhost:3000.attacker.test', 'https://erp.example.test'), false);
      const headers = syncHeaders('http://localhost:3000', 'https://erp.example.test');
      assert.equal(headers.get('access-control-allow-origin'), 'http://localhost:3000');
      assert.equal(headers.get('access-control-allow-credentials'), null);
      const allowed = await OPTIONS(new Request('https://erp.example.test/api/sync', { method: 'OPTIONS', headers: { origin: 'http://localhost:3000' } }));
      assert.equal(allowed.status, 204);
      const rejected = await OPTIONS(new Request('https://erp.example.test/api/sync', { method: 'OPTIONS', headers: { origin: 'https://unapproved.example.test' } }));
      assert.equal(rejected.status, 403);
      assert.equal(rejected.headers.get('access-control-allow-origin'), null);
    });
    await t.test('unconfigured status is explicit and returns no secrets or device records to unauthenticated callers', async () => {
      const anonymous = await GET(new Request('https://erp.example.test/api/sync'));
      assert.equal(anonymous.status, 401);
      const status = await GET(new Request('https://erp.example.test/api/sync', { headers: { authorization: `Bearer ${token}` } }));
      assert.deepEqual(await status.json(), { configured: false, hasRecords: false, devices: [] });
      assert.equal(status.headers.get('cache-control'), 'no-store');
      const upload = await POST(new Request('https://erp.example.test/api/sync', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}' }));
      assert.equal(upload.status, 503);
      assert.match((await upload.json()).error, /ERP_SYNC_DATABASE_URL/);
      const csrf = await POST(new Request('https://erp.example.test/api/sync', { method: 'POST', headers: { origin: 'http://localhost:3000' }, body: '{}' }));
      assert.equal(csrf.status, 401);
    });
    await t.test('JSON parsing rejects invalid UTF-8, malformed data, and oversized streaming uploads', async () => {
      assert.deepEqual(await readSyncBody(new Request('https://erp.example.test', { method: 'POST', body: '{"version":1}' })), { version: 1 });
      await assert.rejects(readSyncBody(new Request('https://erp.example.test', { method: 'POST', body: '{bad-json}' })), SyncValidationError);
      await assert.rejects(readSyncBody(new Request('https://erp.example.test', { method: 'POST', body: new Uint8Array([0xff]) })), SyncValidationError);
      let cancelled = false;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) { controller.enqueue(new Uint8Array(MAX_SYNC_BYTES + 1)); },
        cancel() { cancelled = true; },
      });
      const streamed = new Request('https://erp.example.test', { method: 'POST', body: stream, duplex: 'half' } as RequestInit & { duplex: 'half' });
      await assert.rejects(readSyncBody(streamed), /too large/);
      assert.equal(cancelled, true);
    });
  } finally {
    for (const [key, value] of Object.entries({ ERP_SYNC_TOKEN: original.token, ERP_SYNC_ALLOWED_ORIGINS: original.origins, ERP_SYNC_DATABASE_URL: original.database })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('PostgreSQL adapter releases connections and rolls back failed batches', async () => {
  const queries: string[] = [];
  let releases = 0;
  const pool = {
    async connect() {
      return { async query(sql: string) { queries.push(sql); return { rows: [] }; }, release() { releases++; } };
    },
  } as unknown as Pick<Pool, 'connect'>;
  const database = postgresSyncDatabase(pool);
  const value = await database.transaction(async (client) => { await client.query('fixture write'); return 'committed'; });
  assert.equal(value, 'committed');
  assert.deepEqual(queries, ['BEGIN', 'fixture write', 'COMMIT']);
  queries.length = 0;
  const failure = new Error('fixture failure');
  await assert.rejects(database.transaction(async () => { throw failure; }), (error) => error === failure);
  assert.deepEqual(queries, ['BEGIN', 'ROLLBACK']);
  assert.equal(releases, 2);
});
