import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';
import { getDb, saveDb } from '@/lib/server/db';

export async function POST(req: NextRequest) {
  const auth = authenticateRequest(req);
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const enrolled = Boolean(body.enrolled ?? true);

  const db = getDb();
  const user = db.users.find((u) => u.id === auth.user.sub);
  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  user.biometricEnrolled = enrolled;
  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    action: enrolled ? 'BIOMETRIC_ENROLLED' : 'BIOMETRIC_DISABLED',
    entityType: 'Security',
    entityId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    branchName: user.branchName,
    details: `Device biometric quick-unlock ${enrolled ? 'enabled' : 'disabled'}`,
    timestamp: new Date().toISOString(),
  });
  saveDb(db);

  return NextResponse.json({
    biometricEnrolled: user.biometricEnrolled,
  });
}
