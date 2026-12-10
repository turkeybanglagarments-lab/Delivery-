import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';
import { getDb, saveDb } from '@/lib/server/db';

export async function GET(req: NextRequest) {
  const auth = authenticateRequest(req, 'charges');
  if ('error' in auth) return auth.error;
  const db = getDb();
  return NextResponse.json({
    chargeRules: db.chargeRules,
    auditLogs: db.auditLogs.filter((a) => a.entityType === 'DeliveryCharge').slice(0, 20),
  });
}

export async function POST(req: NextRequest) {
  const auth = authenticateRequest(req, 'charges');
  if ('error' in auth) return auth.error;
  if (!['Super Admin', 'Admin', 'Manager'].includes(auth.user.role)) {
    return NextResponse.json(
      { error: 'Forbidden: Only Admin or Manager can modify delivery charges.' },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const ruleName = String(body.ruleName || '').trim().slice(0, 120);
  if (!ruleName) return NextResponse.json({ error: 'Rule name required' }, { status: 400 });

  const db = getDb();
  const now = new Date().toISOString();
  const rule = {
    id: `chg-${Date.now()}`,
    ruleName,
    areaZone: String(body.areaZone || 'Dhaka Metro').slice(0, 100),
    branchName: String(body.branchName || auth.user.branchName).slice(0, 100),
    courierName: String(body.courierName || 'Pathao').slice(0, 80),
    chargeType: (body.chargeType || 'Zone') as 'Area' | 'Zone' | 'Branch' | 'Courier' | 'Weight' | 'Quantity' | 'Distance' | 'Fixed',
    customerCharge: Math.max(0, Number(body.customerCharge) || 0),
    actualCourierCharge: Math.max(0, Number(body.actualCourierCharge) || 0),
    extraCost: Math.max(0, Number(body.extraCost) || 0),
    returnCharge: Math.max(0, Number(body.returnCharge) || 0),
    weightLimitKg: Math.max(0.5, Number(body.weightLimitKg) || 5),
    updatedAt: now,
    updatedBy: auth.user.fullName,
  };

  db.chargeRules.unshift(rule);
  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    action: 'CREATE_DELIVERY_CHARGE',
    entityType: 'DeliveryCharge',
    entityId: rule.id,
    actorName: auth.user.fullName,
    actorRole: auth.user.role,
    branchName: rule.branchName,
    details: `Created rule ${rule.ruleName}: Customer ৳${rule.customerCharge} vs Courier ৳${rule.actualCourierCharge}`,
    timestamp: now,
  });
  saveDb(db);
  return NextResponse.json({ rule }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = authenticateRequest(req, 'charges');
  if ('error' in auth) return auth.error;
  if (!['Super Admin', 'Admin', 'Manager'].includes(auth.user.role)) {
    return NextResponse.json(
      { error: 'Forbidden: Only Admin or Manager can edit delivery charges.' },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const db = getDb();
  const rule = db.chargeRules.find((r) => r.id === body.id);
  if (!rule) return NextResponse.json({ error: 'Rule not found' }, { status: 404 });

  const prev = `${rule.customerCharge}/${rule.actualCourierCharge}`;
  if (typeof body.customerCharge === 'number') rule.customerCharge = Math.max(0, body.customerCharge);
  if (typeof body.actualCourierCharge === 'number') rule.actualCourierCharge = Math.max(0, body.actualCourierCharge);
  if (typeof body.extraCost === 'number') rule.extraCost = Math.max(0, body.extraCost);
  if (typeof body.returnCharge === 'number') rule.returnCharge = Math.max(0, body.returnCharge);

  const now = new Date().toISOString();
  rule.updatedAt = now;
  rule.updatedBy = auth.user.fullName;

  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    action: 'UPDATE_DELIVERY_CHARGE',
    entityType: 'DeliveryCharge',
    entityId: rule.id,
    actorName: auth.user.fullName,
    actorRole: auth.user.role,
    branchName: rule.branchName,
    details: `Updated ${rule.ruleName} from ${prev} to ${rule.customerCharge}/${rule.actualCourierCharge}`,
    timestamp: now,
  });
  saveDb(db);
  return NextResponse.json({ rule });
}
