import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, validateExternalUrl } from '@/lib/server/auth';
import { getDb, saveDb, StoredCourierRecord } from '@/lib/server/db';
import { CourierCompany } from '@/lib/types';

function sanitizeCourier(c: StoredCourierRecord): CourierCompany {
  return {
    id: c.id,
    name: c.name,
    code: c.code,
    apiBaseUrl: c.apiBaseUrl,
    hasApiKey: Boolean(c.apiKeyEncrypted || c.hasApiKey),
    hasApiSecret: Boolean(c.apiSecretEncrypted || c.hasApiSecret),
    maskedKey: c.apiKeyEncrypted ? '••••-CONFIGURED' : undefined,
    trackingUrlTemplate: c.trackingUrlTemplate,
    serviceArea: c.serviceArea,
    deliveryCharge: c.deliveryCharge,
    codChargePercent: c.codChargePercent,
    returnCharge: c.returnCharge,
    pickupCharge: c.pickupCharge,
    active: c.active,
    branches: c.branches,
    integrationMode: c.integrationMode,
  };
}

export async function GET(req: NextRequest) {
  const auth = authenticateRequest(req, 'couriers');
  if ('error' in auth) return auth.error;
  const db = getDb();
  return NextResponse.json({ couriers: db.couriers.map(sanitizeCourier) });
}

export async function POST(req: NextRequest) {
  const auth = authenticateRequest(req, 'couriers');
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const name = String(body.name || '').trim().slice(0, 80);
  const code = String(body.code || name.toUpperCase().replace(/[^A-Z0-9]/g, '')).slice(0, 24);
  if (!name) return NextResponse.json({ error: 'Courier name required' }, { status: 400 });

  const apiBaseUrl = String(body.apiBaseUrl || '').trim();
  const urlCheck = validateExternalUrl(apiBaseUrl);
  if (!urlCheck.valid) {
    return NextResponse.json({ error: urlCheck.reason }, { status: 400 });
  }

  const db = getDb();
  const hasApiKey = Boolean(body.apiKey && String(body.apiKey).trim());
  const hasApiSecret = Boolean(body.apiSecret && String(body.apiSecret).trim());

  const rec: StoredCourierRecord = {
    id: `cour-${Date.now()}`,
    name,
    code,
    apiBaseUrl,
    hasApiKey,
    hasApiSecret,
    apiKeyEncrypted: hasApiKey ? '[MASKED_SERVER_SECRET]' : undefined,
    apiSecretEncrypted: hasApiSecret ? '[MASKED_SERVER_SECRET]' : undefined,
    trackingUrlTemplate: String(body.trackingUrlTemplate || '').slice(0, 250),
    serviceArea: String(body.serviceArea || 'Nationwide').slice(0, 150),
    deliveryCharge: Math.max(0, Number(body.deliveryCharge) || 100),
    codChargePercent: Math.max(0, Number(body.codChargePercent) || 1),
    returnCharge: Math.max(0, Number(body.returnCharge) || 50),
    pickupCharge: Math.max(0, Number(body.pickupCharge) || 0),
    active: true,
    branches: ['Dhaka Branch'],
    integrationMode: hasApiKey && apiBaseUrl ? 'API' : 'Manual & Tracking URL',
  };

  db.couriers.push(rec);
  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    action: 'ADD_COURIER',
    entityType: 'Courier',
    entityId: rec.code,
    actorName: auth.user.fullName,
    actorRole: auth.user.role,
    branchName: auth.user.branchName,
    details: `Configured courier ${rec.name} (${rec.integrationMode})`,
    timestamp: new Date().toISOString(),
  });
  saveDb(db);
  return NextResponse.json({ courier: sanitizeCourier(rec) }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = authenticateRequest(req, 'couriers');
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const db = getDb();
  const courier = db.couriers.find((c) => c.id === body.id);
  if (!courier) return NextResponse.json({ error: 'Courier not found' }, { status: 404 });

  if (typeof body.active === 'boolean') courier.active = body.active;
  if (typeof body.apiBaseUrl === 'string') {
    const check = validateExternalUrl(body.apiBaseUrl);
    if (!check.valid) return NextResponse.json({ error: check.reason }, { status: 400 });
    courier.apiBaseUrl = body.apiBaseUrl.trim();
  }
  if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
    courier.hasApiKey = true;
    courier.apiKeyEncrypted = '[MASKED_SERVER_SECRET]';
    courier.integrationMode = courier.apiBaseUrl ? 'API' : 'Manual & Tracking URL';
  }
  if (typeof body.apiSecret === 'string' && body.apiSecret.trim()) {
    courier.hasApiSecret = true;
    courier.apiSecretEncrypted = '[MASKED_SERVER_SECRET]';
  }
  if (typeof body.deliveryCharge === 'number') {
    courier.deliveryCharge = Math.max(0, body.deliveryCharge);
  }
  saveDb(db);
  return NextResponse.json({ courier: sanitizeCourier(courier) });
}
