import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { computeReportsPayload } from '@/lib/reports-utils';

export async function GET(req: NextRequest) {
  const auth = authenticateRequest(req, 'reports');
  if ('error' in auth) return auth.error;

  const db = getDb();
  const range = req.nextUrl.searchParams.get('range') || '7d';
  const branchId = req.nextUrl.searchParams.get('branchId') || 'all';

  return NextResponse.json(computeReportsPayload(db, range, branchId));
}
