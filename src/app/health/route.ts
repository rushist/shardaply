import { connection } from 'next/server';

/** Public liveness only: monitoring must not query PostgreSQL or access business records. */
export async function GET() {
  await connection();
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}

export async function HEAD() {
  await connection();
  return new Response(null, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
