import { requireApiAccess } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { allocateDocumentNumber, DocumentNumberError, withDocumentTransaction } from '@/lib/documentNumber';

export async function GET(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    const { searchParams } = new URL(request.url);
    const billingStatus = searchParams.get('billingStatus');
    const challanNumber = searchParams.get('challanNumber');
    const id = searchParams.get('id');

    const challans = await prisma.deliveryChallan.findMany({
      where: {
        ...(id ? { id } : {}),
        ...(billingStatus ? { billingStatus } : {}),
        ...(challanNumber ? { challanNumber } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(challans);
  } catch (error: any) {
    if (error?.digest === 'NEXT_PRERENDER_INTERRUPTED') throw error;
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    const body = await request.json();
    const requestId = body.createOnly === true ? body.requestId : undefined;
    if (requestId !== undefined &&
        (typeof requestId !== 'string' || !/^challan-[a-zA-Z0-9-]{8,100}$/.test(requestId))) {
      return NextResponse.json({ error: 'Invalid draft identifier. Reload the challan form.' }, { status: 400 });
    }
    const result = await withDocumentTransaction(async (db) => {
      if (requestId) {
        const saved = await db.deliveryChallan.findUnique({ where: { id: requestId } });
        if (saved) {
          const itemsJson = typeof body.itemsJson === 'string' ? body.itemsJson : JSON.stringify(body.itemsJson);
          if (saved.challanDate !== body.challanDate || saved.partyName !== body.partyName ||
              saved.status !== (body.status || 'Dispatched') || saved.itemsJson !== itemsJson) {
            throw new DocumentNumberError(
              `This draft was already saved as challan #${saved.challanNumber}. Your latest draft is kept. Open the saved challan to edit it.`
            );
          }
          return { challan: saved, existed: true };
        }
      }
      const requestedNumber = String(body.challanNumber || '').trim();
      const existing = body.createOnly !== true && requestedNumber
        ? await db.deliveryChallan.findUnique({ where: { challanNumber: requestedNumber } })
        : null;
      let challanNumber = existing?.challanNumber;
      if (!challanNumber && body.billingStatus === 'Billed') {
        const invoiceNumber = String(body.invoiceNumber || '').trim();
        const sale = await db.saleInvoice.findUnique({ where: { invoiceNumber } });
        if (!sale || invoiceNumber !== requestedNumber) {
          throw new DocumentNumberError('A billed challan must use its sales invoice number.');
        }
        const linked = await db.deliveryChallan.findFirst({ where: { invoiceNumber } });
        if (linked) throw new DocumentNumberError('This invoice already has a delivery challan.');
        challanNumber = invoiceNumber;
      }
      challanNumber ??= await allocateDocumentNumber(db);
      const data = {
        ...(requestId ? { id: requestId } : {}),
        challanNumber,
        challanDate: body.challanDate || new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }).replaceAll('/', '-'),
        partyName: body.partyName || 'Counter Sales',
        taxableValue: Number(body.taxableValue) || 0,
        cgst: Number(body.cgst) || 0,
        sgst: Number(body.sgst) || 0,
        igst: Number(body.igst) || 0,
        totalAmount: Number(body.totalAmount) || 0,
        status: body.status || 'Dispatched',
        itemsJson: body.itemsJson ? (typeof body.itemsJson === 'string' ? body.itemsJson : JSON.stringify(body.itemsJson)) : null,
        billingStatus: body.billingStatus || existing?.billingStatus || 'Unbilled',
        invoiceNumber: body.invoiceNumber !== undefined ? body.invoiceNumber : (existing?.invoiceNumber || null),
      };
      const challan = existing
        ? await db.deliveryChallan.update({ where: { id: existing.id }, data })
        : await db.deliveryChallan.create({ data });
      return { challan, existed: Boolean(existing) };
    });
    return NextResponse.json(result.challan, { status: result.existed ? 200 : 201 });
  } catch (error: any) {
    if (error instanceof DocumentNumberError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: error.message || 'Failed to save delivery challan' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    const body = await request.json();
    if (typeof body.id === 'string' && body.id) {
      const { id, challanDate, partyName, status, itemsJson } = body;
      const updatedAt = new Date(body.updatedAt);
      if (!Number.isFinite(updatedAt.getTime()) || typeof challanDate !== 'string' || !challanDate.trim() ||
          typeof partyName !== 'string' || !partyName.trim() || typeof status !== 'string' ||
          typeof itemsJson !== 'string') {
        return NextResponse.json({ error: 'Missing or invalid challan details' }, { status: 400 });
      }
      // Update dispatch details by ID and keep billing fields managed by the sales flow.
      const updated = await prisma.deliveryChallan.update({
        where: { id, updatedAt },
        data: { challanDate, partyName, status, itemsJson },
      }).catch(async (error) => {
        if (error.code !== 'P2025') throw error;
        const current = await prisma.deliveryChallan.findUnique({ where: { id } });
        if (current && current.challanDate === challanDate && current.partyName === partyName &&
            current.status === status && current.itemsJson === itemsJson) {
          return current;
        }
        throw error;
      });
      return NextResponse.json(updated);
    }

    const rawNumber = (body.challanNumber || '').toString().trim();
    const { challanNumber: _raw, ...updates } = body;
    if (!rawNumber) {
      return NextResponse.json({ error: 'challanNumber is required' }, { status: 400 });
    }
    const updated = await prisma.deliveryChallan.update({
      where: { challanNumber: rawNumber },
      data: updates,
    });
    return NextResponse.json(updated);
  } catch (error: any) {
    if (error?.code === 'P2025') {
      return NextResponse.json(
        { error: 'This challan changed or was removed. Reopen it from the register before saving.' },
        { status: 409 },
      );
    }
    console.error('Error in PATCH /api/delivery-challans:', error);
    return NextResponse.json({ error: error.message || 'Failed to update delivery challan' }, { status: 500 });
  }
}
