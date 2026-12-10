import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';
import { clearAllAppData, getDb, saveDb } from '@/lib/server/db';

export async function GET(req: NextRequest) {
  const auth = authenticateRequest(req);
  if ('error' in auth) return auth.error;
  const db = getDb();
  const normalizedSettings = {
    ...db.settings,
    companyWhatsappNumber: db.settings.companyWhatsappNumber || '+8801711000000',
  };
  return NextResponse.json({
    settings: normalizedSettings,
    branches: db.branches,
    loginActivity:
      auth.user.role === 'Super Admin' || auth.user.role === 'Admin'
        ? db.loginActivity.slice(0, 20)
        : [],
    auditLogs:
      auth.user.role === 'Super Admin' || auth.user.role === 'Admin'
        ? db.auditLogs.slice(0, 30)
        : [],
  });
}

export async function PATCH(req: NextRequest) {
  const auth = authenticateRequest(req);
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const db = getDb();

  if (body.action === 'clear_all_data' || body.action === 'reset_sample_data') {
    if (!['Super Admin', 'Admin'].includes(auth.user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const clean = clearAllAppData();
    return NextResponse.json({ settings: clean.settings, cleared: true });
  }

  // Personal UI preferences allowed for any authenticated user
  if (typeof body.reducedMotion === 'boolean') {
    db.settings.reducedMotion = body.reducedMotion;
  }
  if (body.defaultLanguage === 'en' || body.defaultLanguage === 'bn') {
    db.settings.defaultLanguage = body.defaultLanguage;
  }
  if (
    body.animationQuality === 'High' ||
    body.animationQuality === 'Balanced' ||
    body.animationQuality === 'Low'
  ) {
    db.settings.animationQuality = body.animationQuality;
  }

  // System & Company configuration restricted to Admin / Super Admin
  const isAdmin = auth.user.role === 'Super Admin' || auth.user.role === 'Admin';
  if (isAdmin) {
    if (typeof body.companyName === 'string' && body.companyName.trim()) {
      db.settings.companyName = body.companyName.trim().slice(0, 120);
    }
    if (typeof body.tagline === 'string') {
      db.settings.tagline = body.tagline.trim().slice(0, 140);
    }
    if (typeof body.autoLogoutMinutes === 'number') {
      db.settings.autoLogoutMinutes = Math.min(240, Math.max(5, body.autoLogoutMinutes));
    }
    if (typeof body.notifyWhatsappEnabled === 'boolean') {
      db.settings.notifyWhatsappEnabled = body.notifyWhatsappEnabled;
    }
    if (typeof body.companyWhatsappNumber === 'string') {
      db.settings.companyWhatsappNumber = body.companyWhatsappNumber.trim().slice(0, 30);
    }
    if (typeof body.notifySmsEnabled === 'boolean') {
      db.settings.notifySmsEnabled = body.notifySmsEnabled;
    }
    if (typeof body.notifyEmailEnabled === 'boolean') {
      db.settings.notifyEmailEnabled = body.notifyEmailEnabled;
    }
  }

  saveDb(db);
  return NextResponse.json({ settings: db.settings });
}
