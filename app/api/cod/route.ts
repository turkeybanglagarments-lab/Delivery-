import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';
import { getDb, saveDb } from '@/lib/server/db';
import { PaymentMethod } from '@/lib/types';

export async function GET(req: NextRequest) {
  const auth = authenticateRequest(req, 'cod');
  if ('error' in auth) return auth.error;
  const db = getDb();

  let collections = db.codCollections;
  if (auth.user.role === 'Delivery Person') {
    collections = collections.filter(
      (c) => c.collectedByName.toLowerCase() === auth.user.fullName.toLowerCase()
    );
  }
  return NextResponse.json({ collections });
}

export async function POST(req: NextRequest) {
  const auth = authenticateRequest(req, 'cod');
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const db = getDb();
  const order = db.orders.find(
    (o) => o.id === body.orderId || o.deliveryOrderId === body.deliveryOrderId
  );
  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  const collectedAmount = Math.max(0, Number(body.collectedAmount) || 0);
  if (collectedAmount <= 0) {
    return NextResponse.json({ error: 'Collected amount must be > 0' }, { status: 400 });
  }

  const courierCharge = Math.max(0, Number(body.courierCharge) || order.actualCourierCost);
  const returnCharge = Math.max(0, Number(body.returnCharge) || 0);
  const otherCharges = Math.max(0, Number(body.otherCharges) || 0);
  const expectedSettlement = Math.max(
    0,
    collectedAmount - courierCharge - returnCharge - otherCharges
  );
  const now = new Date().toISOString();

  const entry = {
    id: `cod-${Date.now()}`,
    receiptNumber: `RCP-TBG-${9000 + db.codCollections.length + 1}`,
    orderId: order.id,
    deliveryOrderId: order.deliveryOrderId,
    customerName: order.customerName,
    collectedByType: (auth.user.role === 'Delivery Person' ? 'Rider' : 'Courier') as 'Rider' | 'Courier',
    collectedByName: String(body.collectedByName || auth.user.fullName).slice(0, 100),
    branchName: order.branchName,
    expectedCod: order.codAmount,
    collectedAmount,
    paymentMethod: (body.paymentMethod as PaymentMethod) || 'Cash',
    courierCharge,
    returnCharge,
    otherCharges,
    expectedSettlement,
    actualSettlement: 0,
    difference: expectedSettlement,
    status: 'Settlement Pending' as const,
    createdAt: now,
    remarks: String(body.remarks || 'COD Collection recorded').slice(0, 200),
  };

  order.paidAmount += collectedAmount;
  order.dueAmount = Math.max(0, order.orderAmount - order.paidAmount);

  db.codCollections.unshift(entry);
  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    action: 'COD_COLLECTION',
    entityType: 'COD',
    entityId: entry.receiptNumber,
    actorName: auth.user.fullName,
    actorRole: auth.user.role,
    branchName: order.branchName,
    details: `Collected ৳${collectedAmount} via ${entry.paymentMethod} for ${order.deliveryOrderId}`,
    timestamp: now,
  });
  saveDb(db);
  return NextResponse.json({ collection: entry }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = authenticateRequest(req, 'cod');
  if ('error' in auth) return auth.error;

  if (!['Super Admin', 'Admin', 'Manager', 'Accounts Officer'].includes(auth.user.role)) {
    return NextResponse.json(
      { error: 'Forbidden: Only Accounts Officer, Manager, or Admin can verify COD settlement.' },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const db = getDb();
  const entry = db.codCollections.find((c) => c.id === body.id);
  if (!entry) return NextResponse.json({ error: 'COD record not found' }, { status: 404 });

  const actualSettlement = Math.max(0, Number(body.actualSettlement));
  if (!Number.isFinite(actualSettlement) || actualSettlement <= 0) {
    return NextResponse.json(
      { error: 'Verified settlement requires a positive actual settlement amount.' },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  entry.actualSettlement = actualSettlement;
  entry.difference = entry.expectedSettlement - actualSettlement;
  entry.status = 'Settlement Verified';
  entry.verifiedBy = auth.user.fullName;
  entry.verifiedAt = now;
  if (body.remarks) entry.remarks = String(body.remarks).slice(0, 200);

  db.notifications.unshift({
    id: `ntf-${Date.now()}`,
    event: 'COD Settlement',
    titleEn: `COD Verified · ${entry.receiptNumber}`,
    titleBn: `সিওডি যাচাইকৃত · ${entry.receiptNumber}`,
    messageEn: `Settlement of ৳${actualSettlement} verified for ${entry.deliveryOrderId}.`,
    messageBn: `${entry.deliveryOrderId}-এর ৳${actualSettlement} সেটেলমেন্ট যাচাই সম্পন্ন হয়েছে।`,
    channel: 'In-App',
    orderId: entry.orderId,
    read: false,
    createdAt: now,
  });

  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    action: 'VERIFY_COD_SETTLEMENT',
    entityType: 'COD',
    entityId: entry.receiptNumber,
    actorName: auth.user.fullName,
    actorRole: auth.user.role,
    branchName: entry.branchName,
    details: `Verified ৳${actualSettlement} (Diff: ৳${entry.difference})`,
    timestamp: now,
  });

  saveDb(db);
  return NextResponse.json({ collection: entry });
}
