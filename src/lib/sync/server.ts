import { Pool } from 'pg';
import { SyncStore, type SyncDatabase, type SyncSqlClient } from './store';

/** The sync store is separate from the laptop's SQLite business database. */
export function postgresSyncDatabase(pool: Pick<Pool, 'connect'>): SyncDatabase {
  return {
    async transaction<T>(callback: (client: SyncSqlClient) => Promise<T>): Promise<T> {
      const connection = await pool.connect();
      try {
        await connection.query('BEGIN');
        const client: SyncSqlClient = {
          async query<Row>(sql: string, parameters?: unknown[]) {
            const result = await connection.query(sql, parameters);
            return { rows: result.rows as Row[] };
          },
        };
        const result = await callback(client);
        await connection.query('COMMIT');
        return result;
      } catch (error) {
        try { await connection.query('ROLLBACK'); } catch { /* Keep the original transaction error. */ }
        throw error;
      } finally {
        connection.release();
      }
    },
  };
}

type SyncGlobal = typeof globalThis & { erpCloudSync?: { url: string; store: SyncStore; pool: Pool } };

export function getSyncStore(): SyncStore | null {
  const url = process.env.ERP_SYNC_DATABASE_URL?.trim();
  if (!url) return null;
  const cache = globalThis as SyncGlobal;
  if (!cache.erpCloudSync || cache.erpCloudSync.url !== url) {
    if (!/^postgres(?:ql)?:\/\//i.test(url)) throw new Error('ERP_SYNC_DATABASE_URL must be a PostgreSQL connection URL.');
    const previousPool = cache.erpCloudSync?.pool;
    const pool = new Pool({
      connectionString: url,
      max: 3,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 10_000,
      allowExitOnIdle: true,
    });
    // Idle connection failures must not terminate the web process. Requests report a recoverable sync error.
    pool.on('error', () => {});
    cache.erpCloudSync = { url, pool, store: new SyncStore(postgresSyncDatabase(pool)) };
    if (previousPool) void previousPool.end().catch(() => {});
  }
  return cache.erpCloudSync.store;
}

/** Reuse the bounded cloud pool for authentication without syncing session records. */
export function getCloudDatabase(): SyncDatabase | null {
  if (!process.env.ERP_SYNC_DATABASE_URL?.trim()) return null;
  getSyncStore();
  return postgresSyncDatabase((globalThis as SyncGlobal).erpCloudSync!.pool);
}
