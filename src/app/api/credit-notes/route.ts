import { requireApiAccess } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    const notes = await prisma.creditNote.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(notes);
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
    const note = await prisma.creditNote.create({
      data: {
        creditNoteNumber: body.creditNoteNumber || `CN-${Date.now().toString().slice(-4)}`,
        creditNoteDate: body.creditNoteDate || '12-10-2026',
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
    return NextResponse.json(note, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
