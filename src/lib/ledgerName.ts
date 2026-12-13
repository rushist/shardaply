import type { Prisma } from '@/generated/prisma/client';
import { partyNameKey } from './partyName';

export class DuplicateLedgerNameError extends Error {}

export async function assertUniqueLedgerName(db: Prisma.TransactionClient, ledger: { id: string; name: string }) {
  const key = partyNameKey(ledger.name);
  const otherLedgers = await db.ledger.findMany({ where: { id: { not: ledger.id } }, select: { name: true } });
  if (otherLedgers.some(({ name }) => partyNameKey(name) === key)) throw new DuplicateLedgerNameError();
}
