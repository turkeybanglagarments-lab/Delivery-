import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';
import { getDb, saveDb } from '@/lib/server/db';

export async function GET(req: NextRequest) {
  const auth = authenticateRequest(req, 'notifications');
  if ('error' in auth) return auth.error;
  const db = getDb();
  return NextResponse.json({ notifications: db.notifications.slice(0, 40) });
}

export async function PATCH(req: NextRequest) {
  const auth = authenticateRequest(req, 'notifications');
  if ('error' in auth) return auth.error;
  const body = await req.json().catch(() => ({}));
  const db = getDb();

  if (body.markAllRead) {
    db.notifications.forEach((n) => {
      n.read = true;
    });
  } else if (body.id) {
    const n = db.notifications.find((item) => item.id === body.id);
    if (n) n.read = true;
  }
  saveDb(db);
  return NextResponse.json({ notifications: db.notifications.slice(0, 40) });
}
