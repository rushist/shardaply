import { loadEnvConfig } from '@next/env';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import { browserMigrationSnapshot, browserSnapshotFingerprint } from '../src/lib/localSync/browserMigration';
import type { LocalDatabase } from '../src/lib/localSync/database';
import { parseSyncRequest } from '../src/lib/sync/validation';
import { postgresSyncDatabase } from '../src/lib/sync/server';
import { SyncStore } from '../src/lib/sync/store';

async function main() {
  loadEnvConfig(process.cwd());
  const args = process.argv.slice(2);
  const source = args[args.indexOf('--snapshot') + 1];
  if (!args.includes('--snapshot') || !source || source.startsWith('--')) throw new Error('Use --snapshot backups/FILENAME.db [--apply].');
  const filename = path.resolve(source);
  const backups = path.resolve('backups') + path.sep;
  if (!filename.startsWith(backups) || !filename.endsWith('.db')) throw new Error('Choose a consistent SQLite snapshot from the backups folder.');
  const Database = createRequire(import.meta.url)('better-sqlite3') as new (filename: string, options: { readonly: boolean; fileMustExist: boolean }) => LocalDatabase;
  const db = new Database(filename, { readonly: true, fileMustExist: true });
  const snapshot = (() => { try { return browserMigrationSnapshot(db, randomUUID()); } finally { db.close(); } })();
  // Validate the same complete scalar fields and limits as a real upload before connecting.
  parseSyncRequest({ version: 1, deviceId: `snapshot:${snapshot.importId}`, role: 'laptop', cursor: 0, bootstrap: true,
    numberFloor: snapshot.numberFloor, operations: snapshot.records.map((record, index) => ({
      operationId: `import:${snapshot.importId}:${index}`, table: record.table, entityId: record.id, kind: 'put', baseRevision: 0, data: record.data,
    })) });
  const counts = Object.fromEntries([...new Set(snapshot.records.map(record => record.table))].map(table => [table, snapshot.records.filter(record => record.table === table).length]));
  console.log(`Validated ${snapshot.records.length} business records. Local account passwords are excluded.`);
  if (!args.includes('--apply')) { console.log('Validation only. Add --apply to import into an empty cloud workspace.'); return; }
  const url = process.env.ERP_SYNC_DATABASE_URL_UNPOOLED || process.env.ERP_SYNC_DATABASE_URL;
  if (!url || !/^postgres(?:ql)?:\/\//.test(url)) throw new Error('Configure the private PostgreSQL connection first.');
  const pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 15_000 });
  pool.on('error', () => {});
  try {
    const store = new SyncStore(postgresSyncDatabase(pool));
    const result = await store.importSnapshot(snapshot);
    if (result.results.length !== snapshot.records.length || result.results.some(row => row.status !== 'applied')) throw new Error('The import was not fully acknowledged.');
    const status = await store.status();
    if (!status.hasRecords || status.devices.length) throw new Error('Verify the imported workspace before preparing either device.');
    await mkdir('.deployment', { recursive: true });
    const manifest = { url: 'https://shardaply.netlify.app', importedAt: new Date().toISOString(), backup: path.basename(filename),
      fingerprint: browserSnapshotFingerprint(snapshot), records: snapshot.records.length, counts, numberFloor: snapshot.numberFloor, cursor: result.cursor };
    await writeFile('.deployment/browser-workspace.json', JSON.stringify(manifest, null, 2));
    console.log(`Imported ${snapshot.records.length} business records atomically. No device slots were claimed.`);
    console.log('The laptop and phone can now be prepared from the shared website.');
  } finally { await pool.end(); }
}

void main().catch(() => {
  console.error('Migration did not finish. The SQLite backup is retained; no credentials or business records are printed.');
  process.exitCode = 1;
});
