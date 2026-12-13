import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { partyNameKey } from '@/lib/partyName';
import { assertUniqueLedgerName, DuplicateLedgerNameError } from '@/lib/ledgerName';

export async function GET(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const status = searchParams.get('status');
    const groupName = searchParams.get('group');

    const where: any = {};
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { phone: { contains: search } },
        { gstin: { contains: search } },
        { pan: { contains: search } },
      ];
    }
    if (status !== null && status !== undefined && status !== '') {
      where.status = status === 'true';
    }
    if (groupName && groupName !== 'All') {
      where.group = { name: groupName };
    }

    const [ledgers, allSales] = await Promise.all([
      prisma.ledger.findMany({
        where,
        include: {
          group: true,
        },
        orderBy: { name: 'asc' },
      }),
      prisma.saleInvoice.findMany({
        select: {
          partyName: true,
          invoiceAmount: true,
          paidAmount: true,
          dueAmount: true,
          paymentStatus: true,
        },
      }),
    ]);

    const salesByParty = new Map<string, { billed: number; paid: number; due: number; count: number }>();
    for (const s of allSales) {
      const key = partyNameKey(s.partyName);
      const current = salesByParty.get(key) || { billed: 0, paid: 0, due: 0, count: 0 };
      const billed = Number(s.invoiceAmount) || 0;
      const paid = Number(s.paidAmount) || (s.paymentStatus === 'Paid' ? billed : 0);
      const due = Number(s.dueAmount) || Math.max(0, billed - paid);
      current.billed += billed;
      current.paid += paid;
      current.due += due;
      current.count += 1;
      salesByParty.set(key, current);
    }

    const enhancedLedgers = ledgers.map((l) => {
      const partyData = salesByParty.get(partyNameKey(l.name)) || { billed: 0, paid: 0, due: 0, count: 0 };
      const opBal = Number(l.openingBalance) || 0;
      const net = (l.openingBalanceType === 'Dr' ? opBal : -opBal) + partyData.billed - partyData.paid;
      const closingBalance = Math.abs(net);
      const closingBalanceType = net >= 0 ? 'Dr' : 'Cr';

      return {
        ...l,
        totalBilled: partyData.billed,
        totalPaid: partyData.paid,
        totalDue: partyData.due,
        invoiceCount: partyData.count,
        closingBalance,
        closingBalanceType,
      };
    });

    return NextResponse.json(enhancedLedgers);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const body = await req.json();
    const {
      name,
      groupId,
      phone,
      address,
      gstin,
      pan,
      openingBalance = 0.0,
      openingBalanceType = 'Dr',
      useInOtherCompanies = false,
      status = true,
    } = body;

    if (typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ error: 'Ledger Name is required' }, { status: 400 });
    }
    if (!groupId) {
      return NextResponse.json({ error: 'Group is required' }, { status: 400 });
    }

    const ledger = await prisma.$transaction(async (db) => {
      const created = await db.ledger.create({
        data: {
          name: name.trim(),
          groupId,
          phone: phone?.trim() || null,
          address: address?.trim() || null,
          gstin: gstin?.trim() || null,
          pan: pan?.trim() || null,
          openingBalance: Number(openingBalance) || 0,
          openingBalanceType,
          closingBalance: Number(openingBalance) || 0,
          closingBalanceType: openingBalanceType,
          useInOtherCompanies: Boolean(useInOtherCompanies),
          status: Boolean(status),
        },
        include: { group: true },
      });
      await assertUniqueLedgerName(db, created);
      return created;
    });

    return NextResponse.json(ledger, { status: 201 });
  } catch (error: any) {
    if (error instanceof DuplicateLedgerNameError || error.code === 'P2002') {
      return NextResponse.json({ error: 'A ledger with this name already exists' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
