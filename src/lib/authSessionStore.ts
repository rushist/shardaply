import { createRequire } from 'node:module';
import path from 'node:path';
import type { SyncDatabase, SyncSqlClient } from './sync/store';
import { isCloudMode, CloudAuthConfigurationError } from './cloudAuth';
import { getCloudDatabase } from './sync/server';

export interface StoredAuthSession { token_hash: string; user_id: string; credential: string; expires_at: number; last_seen_at: number }
export interface AuthSessionStore {
  create(row: StoredAuthSession): Promise<void>;
  touch(hash: string, now: number, idleLimit: number): Promise<StoredAuthSession | null>;
  revoke(hash: string): Promise<void>;
}
const schema = `CREATE TABLE IF NOT EXISTS erp_auth_sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, credential TEXT NOT NULL,
  expires_at BIGINT NOT NULL, last_seen_at BIGINT NOT NULL
)`;

export function postgresAuthSessions(database: SyncDatabase): AuthSessionStore {
  const transaction = <T>(work: (client: SyncSqlClient) => Promise<T>) => database.transaction(async client => {
    await client.query(schema);
    return work(client);
  });
  return {
    create: row => transaction(async client => {
      await client.query('DELETE FROM erp_auth_sessions WHERE expires_at <= $1', [Date.now()]);
      await client.query('INSERT INTO erp_auth_sessions (token_hash,user_id,credential,expires_at,last_seen_at) VALUES ($1,$2,$3,$4,$5)', [row.token_hash, row.user_id, row.credential, row.expires_at, row.last_seen_at]);
    }),
    touch: (hash, now, idleLimit) => transaction(async client => {
      const result = await client.query<StoredAuthSession>('UPDATE erp_auth_sessions SET last_seen_at=$1 WHERE token_hash=$2 AND expires_at>$3 AND last_seen_at>$4 RETURNING *', [now, hash, now, now - idleLimit]);
      const row = result.rows[0];
      return row ? { ...row, expires_at: Number(row.expires_at), last_seen_at: Number(row.last_seen_at) } : null;
    }),
    revoke: hash => transaction(async client => { await client.query('DELETE FROM erp_auth_sessions WHERE token_hash=$1', [hash]); }),
  };
}

function sqliteAuthSessions(): AuthSessionStore {
  const Database = createRequire(import.meta.url)('better-sqlite3') as new (filename: string) => import('./localSync/database').LocalDatabase;
  const withDatabase = <T>(work: (db: import('./localSync/database').LocalDatabase) => T) => {
    const db = new Database(path.resolve(process.cwd(), 'dev.db'));
    try { db.exec(schema); return work(db); } finally { db.close(); }
  };
  return {
    async create(row) { withDatabase(db => db.transaction(() => {
      db.prepare('DELETE FROM erp_auth_sessions WHERE expires_at <= ?').run(Date.now());
      db.prepare('INSERT INTO erp_auth_sessions (token_hash,user_id,credential,expires_at,last_seen_at) VALUES (?,?,?,?,?)').run(row.token_hash, row.user_id, row.credential, row.expires_at, row.last_seen_at);
    })()); },
    async touch(hash, now, idleLimit) { return withDatabase(db => db.prepare('UPDATE erp_auth_sessions SET last_seen_at=? WHERE token_hash=? AND expires_at>? AND last_seen_at>? RETURNING *').get(now, hash, now, now - idleLimit) as StoredAuthSession | undefined) ?? null; },
    async revoke(hash) { withDatabase(db => db.prepare('DELETE FROM erp_auth_sessions WHERE token_hash=?').run(hash)); },
  };
}
export function authSessionStore(): AuthSessionStore {
  if (!isCloudMode()) return sqliteAuthSessions();
  const database = getCloudDatabase();
  if (!database) throw new CloudAuthConfigurationError('Cloud sign-in requires ERP_SYNC_DATABASE_URL for revocable sessions.');
  return postgresAuthSessions(database);
}
