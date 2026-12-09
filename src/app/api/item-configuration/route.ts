import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    let config = await prisma.itemConfiguration.findUnique({
      where: { id: 'default-config' },
    });
    if (!config) {
      config = await prisma.itemConfiguration.create({
        data: { id: 'default-config' },
      });
    }
    return NextResponse.json(config);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const body = await req.json();
    const updated = await prisma.itemConfiguration.upsert({
      where: { id: 'default-config' },
      update: body,
      create: {
        id: 'default-config',
        ...body,
      },
    });
    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
