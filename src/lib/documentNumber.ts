import prisma from '@/lib/prisma';
import type { Prisma } from '@/generated/prisma/client';
import { getLocalDevice, numericNumber } from '@/lib/localSync/database';

export class DocumentNumberError extends Error {
  constructor(message: string, public status = 409) {
    super(message);
  }
}

export async function nextDocumentNumber(db: Prisma.TransactionClient = prisma) {
  const device = getLocalDevice();
  if (device.restorePending) throw new DocumentNumberError('Sync this restored laptop before creating a new bill or challan. This protects the numbers already used on both devices.');
  const parity = device.role === 'laptop' ? 1 : 0;
  const [sequence, sales, challans] = await Promise.all([
    db.documentSequence.findUnique({ where: { id: 'sales-challan' } }),
    db.saleInvoice.findMany({ select: { invoiceNumber: true } }),
    db.deliveryChallan.findMany({ select: { challanNumber: true } }),
  ]);
  // The initial high-water protects legacy numbers. Thereafter the other
  // device's register cannot consume this device's odd/even range.
  let highest = Math.max(device.numberFloor, sequence?.lastNumber ?? 0);
  for (const sale of sales) {
    const number = numericNumber(sale.invoiceNumber);
    if (number % 2 === parity) highest = Math.max(highest, number);
  }
  for (const challan of challans) {
    const number = numericNumber(challan.challanNumber);
    if (number % 2 === parity) highest = Math.max(highest, number);
  }
  const next = highest + (highest % 2 === parity ? 2 : 1);
  if (!Number.isSafeInteger(next)) throw new DocumentNumberError('The document number range is exhausted.');
  return String(next);
}

export function withDocumentTransaction<T>(save: (db: Prisma.TransactionClient) => Promise<T>) {
  // Initialize additive metadata before Prisma takes SQLite's write lock.
  getLocalDevice();
  return prisma.$transaction(async (db) => {
    // Acquire SQLite's write lock before reading either register.
    await db.documentSequence.upsert({
      where: { id: 'sales-challan' },
      create: { id: 'sales-challan', lastNumber: 0 },
      update: { lastNumber: { increment: 0 } },
    });
    return save(db);
  }, { maxWait: 10000, timeout: 20000 });
}

export async function allocateDocumentNumber(db: Prisma.TransactionClient) {
  const number = await nextDocumentNumber(db);
  await db.documentSequence.update({
    where: { id: 'sales-challan' },
    data: { lastNumber: Number(number) },
  });
  return number;
}
