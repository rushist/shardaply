import { requireApiAccess } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    const orders = await prisma.purchaseOrder.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(orders);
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
    const order = await prisma.purchaseOrder.create({
      data: {
        orderNumber: body.orderNumber || `PO-${Date.now().toString().slice(-4)}`,
        orderDate: body.orderDate || '12-10-2026',
        supplierName: body.supplierName || 'General Supplier',
        taxableValue: Number(body.taxableValue) || 0,
        cgst: Number(body.cgst) || 0,
        sgst: Number(body.sgst) || 0,
        igst: Number(body.igst) || 0,
        totalAmount: Number(body.totalAmount) || 0,
        status: body.status || 'Pending',
      },
    });
    return NextResponse.json(order, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
