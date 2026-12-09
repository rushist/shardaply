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
          name: { contains: search },
        }
      : {};

    const groups = await prisma.itemGroup.findMany({
      where,
      include: {
        parentGroup: true,
      },
      orderBy: { name: 'asc' },
    });
    return NextResponse.json(groups);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const body = await req.json();
    const { name, parentGroupId } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Group Name is required' }, { status: 400 });
    }

    const group = await prisma.itemGroup.create({
      data: {
        name: name.trim(),
        parentGroupId: parentGroupId || null,
      },
    });

    return NextResponse.json(group, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
