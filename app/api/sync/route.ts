import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';
import { getDb, saveDb } from '@/lib/server/db';
import { DeliveryStatus, PaymentMethod } from '@/lib/types';

export async function POST(req: NextRequest) {
  const auth = authenticateRequest(req);
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const transactionId = String(body.transactionId || '').trim();
  const type = String(body.type || '');
  const payload = (body.payload || {}) as Record<string, unknown>;

  if (!transactionId || !type) {
    return NextResponse.json(
      { error: 'transactionId and type are required' },
      { status: 400 }
    );
  }

  const db = getDb();
  // Server-side idempotency prevents duplicate offline transactions
  if (db.processedSyncTxIds.includes(transactionId)) {
    return NextResponse.json({
      status: 'duplicate_ignored',
      transactionId,
    });
  }

  const now = new Date().toISOString();

  if (type === 'STATUS_UPDATE') {
    const order = db.orders.find(
      (o) => o.id === payload.orderId || o.deliveryOrderId === payload.deliveryOrderId
    );
    if (order && payload.newStatus) {
      const prev = order.status;
      order.status = payload.newStatus as DeliveryStatus;
      order.updatedAt = now;
      order.statusHistory.push({
        id: `sh-sync-${Date.now()}`,
        orderId: order.id,
        previousStatus: prev,
        newStatus: order.status,
        timestamp: now,
        updatedBy: `${auth.user.fullName} (Offline Sync)`,
        updatedByRole: auth.user.role,
        remarks: String(payload.remarks || 'Synchronized from offline queue').slice(0, 200),
        location: order.branchName,
      });
    }
  } else if (type === 'COD_COLLECTION') {
    const order = db.orders.find(
      (o) => o.id === payload.orderId || o.deliveryOrderId === payload.deliveryOrderId
    );
    const amount = Math.max(0, Number(payload.collectedAmount) || 0);
    if (order && amount > 0) {
      db.codCollections.unshift({
        id: `cod-sync-${Date.now()}`,
        receiptNumber: `RCP-SYNC-${9000 + db.codCollections.length + 1}`,
        orderId: order.id,
        deliveryOrderId: order.deliveryOrderId,
        customerName: order.customerName,
        collectedByType: auth.user.role === 'Delivery Person' ? 'Rider' : 'Courier',
        collectedByName: auth.user.fullName,
        branchName: order.branchName,
        expectedCod: order.codAmount,
        collectedAmount: amount,
        paymentMethod: (payload.paymentMethod as PaymentMethod) || 'Cash',
        courierCharge: order.actualCourierCost,
        returnCharge: 0,
        otherCharges: 0,
        expectedSettlement: Math.max(0, amount - order.actualCourierCost),
        actualSettlement: 0,
        difference: Math.max(0, amount - order.actualCourierCost),
        status: 'Settlement Pending',
        createdAt: now,
        remarks: 'Synced from offline mobile queue',
      });
    }
  }

  db.processedSyncTxIds.push(transactionId);
  db.settings.lastSyncTime = now;
  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    action: 'OFFLINE_SYNC_TX',
    entityType: 'SyncQueue',
    entityId: transactionId,
    actorName: auth.user.fullName,
    actorRole: auth.user.role,
    branchName: auth.user.branchName,
    details: `Synchronized ${type} transaction`,
    timestamp: now,
  });
  saveDb(db);

  return NextResponse.json({
    status: 'synced',
    transactionId,
    syncedAt: now,
  });
}
