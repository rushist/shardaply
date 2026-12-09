import { requireApiAccess } from '@/lib/apiAuth';
import { loadReportTables } from '@/lib/reportTables';
import { reportFromTables } from '@/lib/offline/reports';

/** Online and device reports use the same calculations against their respective stores. */
export async function GET(request: Request) {
  const access = await requireApiAccess(request);
  if (access.response) return access.response;
  try {
    const tables = await loadReportTables();
    return reportFromTables(request, tables);
  } catch (error) {
    if (error && typeof error === 'object' && 'digest' in error && error.digest === 'NEXT_PRERENDER_INTERRUPTED') throw error;
    return Response.json({ error: error instanceof Error ? error.message : 'Could not generate report.' }, { status: 500 });
  }
}
