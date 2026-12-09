import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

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
      existing = await prisma.ledger.findFirst({
        where: { name: decodeURIComponent(id) },
      });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Ledger not found' }, { status: 404 });
    }

    const updateLedger = prisma.ledger.update({
      where: { id: existing.id, ...(name && { name: existing.name }) },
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
      const party = { where: { partyName: existing.name }, data: { partyName: name } };
      const supplier = { where: { supplierName: existing.name }, data: { supplierName: name } };
      [updated] = await prisma.$transaction([
        updateLedger,
        prisma.saleInvoice.updateMany(party),
        prisma.saleReturn.updateMany(party),
        prisma.estimateQuote.updateMany(party),
        prisma.debitNote.updateMany(party),
        prisma.salesOrder.updateMany(party),
        prisma.deliveryChallan.updateMany(party),
        prisma.creditNote.updateMany(party),
        prisma.purchaseInvoice.updateMany(supplier),
        prisma.purchaseOrder.updateMany(supplier),
        prisma.purchaseReturn.updateMany(supplier),
      ]);
    } else {
      updated = await updateLedger;
    }

    return NextResponse.json(updated);
  } catch (error: any) {
    if (error.code === 'P2002') {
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
