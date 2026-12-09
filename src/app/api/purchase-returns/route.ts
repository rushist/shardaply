import { requireApiAccess } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    const returns = await prisma.purchaseReturn.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(returns);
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
    const ret = await prisma.purchaseReturn.create({
      data: {
        returnNumber: body.returnNumber || `PR-${Date.now().toString().slice(-4)}`,
        returnDate: body.returnDate || '12-10-2026',
        supplierName: body.supplierName || 'General Supplier',
        taxableValue: Number(body.taxableValue) || 0,
        cgst: Number(body.cgst) || 0,
        sgst: Number(body.sgst) || 0,
        igst: Number(body.igst) || 0,
        totalAmount: Number(body.totalAmount) || 0,
      },
    });
    return NextResponse.json(ret, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
