import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import { getLedgerStatement } from '@/lib/ledgerStatement';
import { generateLedgerStatementPdf } from '@/lib/pdfGenerator';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    const { id } = await params;
    const statement = await getLedgerStatement(id);
    if (!statement) return NextResponse.json({ error: 'Ledger not found' }, { status: 404 });

    const includeBank = request.nextUrl.searchParams.get('includeBank') !== 'false';
    const pdf = generateLedgerStatementPdf(statement, includeBank);
    const filename = encodeURIComponent(statement.client.name.replace(/\s+/g, '_') + '_Statement.pdf');
    return new Response(Buffer.from(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename*=UTF-8''${filename}`,
      },
    });
  } catch (error) {
    console.error('Error generating ledger statement PDF:', error);
    return NextResponse.json({ error: 'Could not generate the ledger statement.' }, { status: 500 });
  }
}
