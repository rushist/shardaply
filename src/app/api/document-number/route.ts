import { requireApiAccess } from '@/lib/apiAuth';
import { connection, NextResponse } from 'next/server';
import { DocumentNumberError, nextDocumentNumber } from '@/lib/documentNumber';

export async function GET(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  await connection();
  try {
    return NextResponse.json({ nextNumber: await nextDocumentNumber() });
  } catch (error) {
    if (error instanceof DocumentNumberError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: 'Could not load the next document number.' }, { status: 500 });
  }
}
