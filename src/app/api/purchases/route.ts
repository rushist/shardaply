import { requireApiAccess } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    const purchases = await prisma.purchaseInvoice.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(purchases);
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
    const purchase = await prisma.purchaseInvoice.create({
      data: {
        invoiceNumber: body.invoiceNumber || `PUR-${Date.now().toString().slice(-4)}`,
        invoiceDate: body.invoiceDate || '12-10-2026',
        supplierName: body.supplierName || 'General Supplier',
        taxableValue: Number(body.taxableValue) || 0,
        cgst: Number(body.cgst) || 0,
        sgst: Number(body.sgst) || 0,
        igst: Number(body.igst) || 0,
        roundOff: Number(body.roundOff) || 0,
        invoiceAmount: Number(body.invoiceAmount) || 0,
        dueAmount: Number(body.dueAmount) || 0,
        paymentStatus: body.paymentStatus || 'Unpaid',
        itemsJson: body.itemsJson || '[]',
      },
    });
    return NextResponse.json(purchase, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
