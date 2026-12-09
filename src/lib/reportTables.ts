import prisma from './prisma';
import { syncTables, type JsonObject } from './sync/protocol';
import type { OfflineTables } from './offline/database';

/** One read transaction supplies the same voucher tables used by offline calculations. */
export async function loadReportTables(): Promise<OfflineTables> {
  const [ledgers, groups, items, itemGroups, units, sales, returns, debitNotes, estimates, purchases, purchaseReturns] = await prisma.$transaction([
    prisma.ledger.findMany(), prisma.accountGroup.findMany(), prisma.item.findMany(), prisma.itemGroup.findMany(), prisma.unitOfMeasurement.findMany(),
    prisma.saleInvoice.findMany(), prisma.saleReturn.findMany(), prisma.debitNote.findMany(), prisma.estimateQuote.findMany(),
    prisma.purchaseInvoice.findMany(), prisma.purchaseReturn.findMany(),
  ]);
  const tables = Object.fromEntries(syncTables.map(table => [table, []])) as unknown as OfflineTables;
  const rows = (data: unknown): JsonObject[] => JSON.parse(JSON.stringify(data));
  Object.assign(tables, { Ledger: rows(ledgers), AccountGroup: rows(groups), Item: rows(items), ItemGroup: rows(itemGroups), UnitOfMeasurement: rows(units),
    SaleInvoice: rows(sales), SaleReturn: rows(returns), DebitNote: rows(debitNotes), EstimateQuote: rows(estimates), PurchaseInvoice: rows(purchases), PurchaseReturn: rows(purchaseReturns) });
  return tables;
}
