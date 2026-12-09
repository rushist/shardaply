import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma, { resetPrismaClient } from '@/lib/prisma';

export async function GET(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const id = searchParams.get('id');
    const docNo = searchParams.get('docNo');

    if (id) {
      const estimate = await prisma.estimateQuote.findUnique({ where: { id } });
      return NextResponse.json(estimate);
    }
    if (docNo) {
      const estimate = await prisma.estimateQuote.findUnique({ where: { documentNumber: docNo } });
      return NextResponse.json(estimate);
    }

    const where: any = {};
    if (search) {
      where.OR = [
        { documentNumber: { contains: search } },
        { partyName: { contains: search } },
      ];
    }

    const estimates = await prisma.estimateQuote.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    // Natural numeric sort descending for documentNumber
    estimates.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeA && timeB && timeA !== timeB) return timeB - timeA;
      const numA = parseInt(String(a.documentNumber).replace(/\D/g, ''), 10);
      const numB = parseInt(String(b.documentNumber).replace(/\D/g, ''), 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) return numB - numA;
      return String(b.documentNumber).localeCompare(String(a.documentNumber), undefined, { numeric: true });
    });

    return NextResponse.json(estimates);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

const safeFloat = (val: any, fallback = 0): number => {
  if (val === null || val === undefined) return fallback;
  const num = typeof val === 'number' ? val : parseFloat(String(val));
  return isNaN(num) ? fallback : num;
};

export async function POST(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const body = await req.json();
    let docNo = body.documentNumber ? String(body.documentNumber).trim() : '';

    if (!docNo) {
      const all = await prisma.estimateQuote.findMany({ select: { documentNumber: true } });
      const numericList = all
        .map((e) => parseInt(e.documentNumber.replace(/\D/g, ''), 10))
        .filter((n) => !isNaN(n) && n > 0);
      const maxNum = numericList.length > 0 ? Math.max(...numericList) : 1000;
      docNo = `EST-${maxNum >= 1000 ? maxNum + 1 : 1001}`;
    }

    const data: any = {
      documentNumber: docNo,
      documentDate: (body.documentDate && String(body.documentDate).trim()) || new Date().toLocaleDateString('en-GB'),
      partyName: (body.partyName && String(body.partyName).trim()) || 'Counter Sales',
      title: body.title ? String(body.title).trim() : null,
      gstin: body.gstin ? String(body.gstin).trim() : null,
      validFor: body.validFor ? String(body.validFor).trim() : '30 Days',
      billingAddress: body.billingAddress ? String(body.billingAddress).trim() : null,
      shippingAddress: body.shippingAddress ? String(body.shippingAddress).trim() : null,
      creditPeriod: body.creditPeriod ? String(body.creditPeriod).trim() : null,
      taxableValue: safeFloat(body.taxableValue),
      cgst: safeFloat(body.cgst),
      sgst: safeFloat(body.sgst),
      igst: safeFloat(body.igst),
      cess: safeFloat(body.cess),
      roundOff: safeFloat(body.roundOff),
      totalAmount: safeFloat(body.totalAmount),
      status: body.status ? String(body.status) : 'Pending',
      user: body.user ? String(body.user) : null,
      invoiceTime: body.invoiceTime ? String(body.invoiceTime) : null,
      itemsJson: body.itemsJson ? (typeof body.itemsJson === 'string' ? body.itemsJson : JSON.stringify(body.itemsJson)) : null,
      termsConditions: body.termsConditions ? String(body.termsConditions) : null,
    };

    const id = body.id ? String(body.id).trim() : null;
    let existing = null;
    if (id) {
      existing = await prisma.estimateQuote.findUnique({ where: { id } });
    }
    if (!existing && docNo) {
      existing = await prisma.estimateQuote.findUnique({ where: { documentNumber: docNo } });
    }
    if (existing && body.createOnly === true) {
      return NextResponse.json({ error: 'This quotation number is already in use. Choose a new number or open the saved quotation to edit it.' }, { status: 409 });
    }

    let estimate: any;
    try {
      if (existing) {
        estimate = await prisma.estimateQuote.update({
          where: { id: existing.id },
          data,
        });
      } else {
        estimate = await prisma.estimateQuote.create({
          data,
        });
      }
    } catch (err: any) {
      console.warn('First attempt at estimate create/update encountered an issue, retrying:', err?.message);
      
      // Try resetting the Prisma Client in case runtime cache is stale
      try {
        resetPrismaClient();
        if (existing) {
          estimate = await prisma.estimateQuote.update({
            where: { id: existing.id },
            data,
          });
        } else {
          estimate = await prisma.estimateQuote.create({
            data,
          });
        }
      } catch (retryErr: any) {
        console.warn('Second attempt with reset client failed, falling back to legacy fields + raw update:', retryErr?.message);
        const { invoiceTime, itemsJson, termsConditions, ...legacyData } = data;
        if (existing) {
          estimate = await prisma.estimateQuote.update({
            where: { id: existing.id },
            data: legacyData,
          });
        } else {
          estimate = await prisma.estimateQuote.create({
            data: legacyData,
          });
        }

        // Persist extra columns directly to SQLite
        try {
          await prisma.$executeRawUnsafe(
            `UPDATE EstimateQuote SET invoiceTime = ?, itemsJson = ?, termsConditions = ? WHERE id = ?`,
            invoiceTime ?? null,
            itemsJson ?? null,
            termsConditions ?? null,
            estimate.id
          );
          estimate.invoiceTime = invoiceTime ?? null;
          estimate.itemsJson = itemsJson ?? null;
          estimate.termsConditions = termsConditions ?? null;
        } catch (rawErr) {
          console.warn('Could not update extra columns via raw query:', rawErr);
        }
      }
    }

    return NextResponse.json(estimate, { status: existing ? 200 : 201 });
  } catch (error: any) {
    console.error('Error in /api/estimates POST:', error);
    return NextResponse.json({ error: error.message || String(error) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const docNo = searchParams.get('docNo');
    if (id) {
      await prisma.estimateQuote.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }
    if (docNo) {
      await prisma.estimateQuote.delete({ where: { documentNumber: docNo } });
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: 'Missing id or docNo' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
