import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { partyNameKey } from '@/lib/partyName';
import { assertUniqueLedgerName, DuplicateLedgerNameError } from '@/lib/ledgerName';

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const { id } = await params;
    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : undefined;
    if (body.name !== undefined && !name) {
      return NextResponse.json({ error: 'Ledger name is required' }, { status: 400 });
    }

    // Find ledger by id or by name
    let existing = await prisma.ledger.findUnique({ where: { id } });
    if (!existing) {
      const nameKey = partyNameKey(decodeURIComponent(id));
      const ledgers = await prisma.ledger.findMany({ orderBy: { name: 'asc' } });
      existing = ledgers.find((ledger) => ledger.name === id) ?? ledgers.find((ledger) => partyNameKey(ledger.name) === nameKey) ?? null;
    }

    if (!existing) {
      return NextResponse.json({ error: 'Ledger not found' }, { status: 404 });
    }

    const ledgerId = existing.id;
    const oldName = existing.name;
    const updateLedger = (db: Pick<typeof prisma, 'ledger'>) => db.ledger.update({
      where: { id: ledgerId, ...(name && { name: oldName }) },
      data: {
        ...(name !== undefined && { name }),
        ...(body.groupId !== undefined && { groupId: body.groupId }),
        ...(body.phone !== undefined && { phone: body.phone ? String(body.phone).trim() : null }),
        ...(body.address !== undefined && { address: body.address ? String(body.address).trim() : null }),
        ...(body.gstin !== undefined && { gstin: body.gstin ? String(body.gstin).trim() : null }),
        ...(body.pan !== undefined && { pan: body.pan ? String(body.pan).trim() : null }),
        ...(body.openingBalance !== undefined && { openingBalance: Number(body.openingBalance) || 0 }),
        ...(body.openingBalanceType !== undefined && { openingBalanceType: body.openingBalanceType }),
        ...(body.closingBalance !== undefined && { closingBalance: Number(body.closingBalance) || 0 }),
        ...(body.closingBalanceType !== undefined && { closingBalanceType: body.closingBalanceType }),
        ...(body.status !== undefined && { status: Boolean(body.status) }),
        ...(body.useInOtherCompanies !== undefined && { useInOtherCompanies: Boolean(body.useInOtherCompanies) }),
      },
      include: { group: true },
    });

    let updated;
    if (name && name !== existing.name) {
      const party = { where: { partyName: oldName }, data: { partyName: name } };
      const supplier = { where: { supplierName: oldName }, data: { supplierName: name } };
      updated = await prisma.$transaction(async (db) => {
        const ledger = await updateLedger(db);
        await assertUniqueLedgerName(db, ledger);
        await db.saleInvoice.updateMany(party);
        await db.saleReturn.updateMany(party);
        await db.estimateQuote.updateMany(party);
        await db.debitNote.updateMany(party);
        await db.salesOrder.updateMany(party);
        await db.deliveryChallan.updateMany(party);
        await db.creditNote.updateMany(party);
        await db.purchaseInvoice.updateMany(supplier);
        await db.purchaseOrder.updateMany(supplier);
        await db.purchaseReturn.updateMany(supplier);
        return ledger;
      });
    } else {
      updated = await updateLedger(prisma);
    }

    return NextResponse.json(updated);
  } catch (error: any) {
    if (error instanceof DuplicateLedgerNameError || error.code === 'P2002') {
      return NextResponse.json({ error: 'A ledger with this name already exists' }, { status: 409 });
    }
    if (error.code === 'P2025') {
      return NextResponse.json({ error: 'The ledger changed. Reload the page and try again.' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const { id } = await params;
    await prisma.ledger.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
