import { existsSync } from 'node:fs';
import path from 'node:path';
import prisma from './prisma';
import { hashPassword, isPasswordHash } from './password';

const migrations = new Map<string, Promise<void>>();
/** Convert all old accounts, including inactive ones, without changing their passwords. */
export function migrateLocalPasswords(): Promise<void> {
  const database = path.resolve(process.cwd(), 'dev.db');
  if (!existsSync(database)) return Promise.resolve();
  const pending = migrations.get(database);
  if (pending) return pending;
  const migration = (async () => {
    const users = await prisma.user.findMany({ select: { id: true, password: true } });
    for (const user of users) {
      if (isPasswordHash(user.password)) continue;
      const encoded = await hashPassword(user.password);
      await prisma.user.updateMany({ where: { id: user.id, password: user.password }, data: { password: encoded } });
    }
  })().finally(() => migrations.delete(database));
  migrations.set(database, migration);
  return migration;
}
