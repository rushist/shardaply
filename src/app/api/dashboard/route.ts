import { requireApiAccess } from '@/lib/apiAuth';
import { connection, NextResponse } from 'next/server';
import { loadReportTables } from '@/lib/reportTables';
import { dashboard } from '@/lib/offline/views';

export async function GET(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  await connection();
  try {
    return NextResponse.json(dashboard(await loadReportTables()));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Dashboard could not be loaded.' }, { status: 500 });
  }
}
