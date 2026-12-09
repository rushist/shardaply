import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';

    const where: any = {};
    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search } },
        { partyName: { contains: search } },
      ];
    }

    const returns = await prisma.saleReturn.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(returns);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const body = await req.json();
    const count = await prisma.saleReturn.count();
    const invoiceNumber = body.invoiceNumber || `SR-${count + 1}`;

    const ret = await prisma.saleReturn.create({
      data: {
        invoiceNumber,
        invoiceDate: body.invoiceDate || new Date().toLocaleDateString('en-GB'),
        partyName: body.partyName || 'Counter Sales',
        taxableValue: Number(body.taxableValue) || 0,
        cgst: Number(body.cgst) || 0,
        sgst: Number(body.sgst) || 0,
        igst: Number(body.igst) || 0,
        roundOff: Number(body.roundOff) || 0,
        invoiceAmount: Number(body.invoiceAmount) || 0,
        dueAmount: Number(body.dueAmount) || 0,
      },
    });

    return NextResponse.json(ret, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
