import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { hashPassword, validateNewPassword } from '@/lib/password';

export async function GET(request: Request) {
  const access = await requireApiAccess(request, { admin: true });
  if (access.response) return access.response;
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        email: true,
        name: true,
        role: true,
        phone: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    return NextResponse.json(users);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const access = await requireApiAccess(req, { admin: true });
  if (access.response) return access.response;
  try {
    const body = await req.json();
    const { username, password, name, role = 'Billing Operator', email, phone } = body;

    if (typeof username !== 'string' || !username.trim() || typeof password !== 'string') {
      return NextResponse.json(
        { error: 'Username and password are required' },
        { status: 400 }
      );
    }
    try { validateNewPassword(password); } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 400 });
    }
    if (typeof role !== 'string' || !['Super Admin', 'Billing Operator', 'Accountant', 'Inventory Manager'].includes(role)) {
      return NextResponse.json({ error: 'Choose a valid account role.' }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({
      where: { username: username.trim() },
    });
    if (existing) {
      return NextResponse.json(
        { error: 'A user with this username already exists' },
        { status: 409 }
      );
    }

    const created = await prisma.user.create({
      data: {
        username: username.trim(),
        password: await hashPassword(password),
        name: (name || username).trim(),
        role: role.trim(),
        email: email ? email.trim() : null,
        phone: phone ? phone.trim() : null,
        status: 'Active',
      },
      select: { id: true, username: true, email: true, name: true, role: true, phone: true, status: true, createdAt: true },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
