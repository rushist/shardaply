import { PrismaClient } from '../generated/prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import path from 'path';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaConstructor?: typeof PrismaClient;
};

export function createPrismaClient(): PrismaClient {
  const dbPath = path.resolve(process.cwd(), 'dev.db');
  const adapter = new PrismaBetterSqlite3({
    url: `file:${dbPath}`,
  });
  return new PrismaClient({ adapter });
}

export function getPrisma(): PrismaClient {
  // Regenerating Prisma Client can replace its constructor during Next.js hot reload.
  if (!globalForPrisma.prisma || globalForPrisma.prismaConstructor !== PrismaClient) {
    return resetPrismaClient();
  }
  return globalForPrisma.prisma;
}

export function resetPrismaClient(): PrismaClient {
  globalForPrisma.prisma = createPrismaClient();
  globalForPrisma.prismaConstructor = PrismaClient;
  return globalForPrisma.prisma;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrisma();
    const value = (client as any)[prop];
    if (typeof value === 'function') {
      return value.bind(client);
    }
    return value;
  },
});

export default prisma;
