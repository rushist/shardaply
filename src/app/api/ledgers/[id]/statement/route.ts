import { requireApiAccess } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import { getLedgerStatement } from '@/lib/ledgerStatement';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireApiAccess(_request);
  if (access.response) return access.response;
  try {
    const { id } = await params;
    const statement = await getLedgerStatement(id);
    if (!statement) return NextResponse.json({ error: 'Ledger not found' }, { status: 404 });
    return NextResponse.json(statement);
  } catch (error) {
    console.error('Error fetching ledger statement:', error);
    return NextResponse.json({ error: 'Could not load the ledger statement.' }, { status: 500 });
  }
}
