import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';

    const where = search
      ? {
          OR: [
            { name: { contains: search } },
            { uqc: { contains: search } },
            { forGst: { contains: search } },
          ],
        }
      : {};

    const units = await prisma.unitOfMeasurement.findMany({
      where,
      orderBy: { name: 'asc' },
    });
    return NextResponse.json(units);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const body = await req.json();
    const { name, uqc, forGst } = body;

    if (!name || !uqc) {
      return NextResponse.json({ error: 'Name and UQC are required' }, { status: 400 });
    }

    const unit = await prisma.unitOfMeasurement.create({
      data: {
        name: name.trim().toUpperCase(),
        uqc: uqc.trim().toUpperCase(),
        forGst: forGst ? forGst.trim().toUpperCase() : '',
      },
    });

    return NextResponse.json(unit, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
