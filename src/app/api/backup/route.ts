import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import { exportDatabaseToJson, importDatabaseFromJson, createDatabaseFileSnapshot } from '@/lib/backup';

export async function GET(req: NextRequest) {
  const access = await requireApiAccess(req, { admin: true });
  if (access.response) return access.response;
  try {
    const { searchParams } = new URL(req.url);
    const format = searchParams.get('format') || 'json';

    if (format === 'snapshot') {
      const filename = await createDatabaseFileSnapshot('manual_snapshot');
      return NextResponse.json({ success: true, message: `Created snapshot ${filename}`, filename });
    }

    const backupData = await exportDatabaseToJson();
    return new NextResponse(JSON.stringify(backupData, null, 2), {
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="erp_backup_${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'The backup could not be created.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const access = await requireApiAccess(req, { admin: true });
  if (access.response) return access.response;
  try {
    const body = await req.json();
    const result = await importDatabaseFromJson(body);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'The backup could not be restored.' }, { status: 409 });
  }
}
