import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';
import { getDb, saveDb } from '@/lib/server/db';
import { FailedReason, ReturnOrder } from '@/lib/types';

export async function GET(req: NextRequest) {
  const auth = authenticateRequest(req, 'returns');
  if ('error' in auth) return auth.error;
  const db = getDb();
  return NextResponse.json({ returns: db.returns });
}

export async function POST(req: NextRequest) {
  const auth = authenticateRequest(req, 'returns');
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const db = getDb();
  const order = db.orders.find(
    (o) => o.id === body.orderId || o.deliveryOrderId === body.deliveryOrderId
  );
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

  const now = new Date().toISOString();
  const ret: ReturnOrder = {
    id: `ret-${Date.now()}`,
    returnNumber: `RET-2025-${String(db.returns.length + 15).padStart(3, '0')}`,
    orderId: order.id,
    deliveryOrderId: order.deliveryOrderId,
    customerName: order.customerName,
    branchName: order.branchName,
    reason: (body.reason as FailedReason) || 'Customer Not Available',
    returnQuantity: Math.max(1, Math.min(order.quantity, Number(body.returnQuantity) || order.quantity)),
    condition: (body.condition as ReturnOrder['condition']) || 'Intact',
    status: 'Return Initiated',
    inventoryRestocked: false, // Never auto-restocked before branch receipt & inspection!
    paymentAdjusted: false,
    remarks: String(body.remarks || '').slice(0, 250),
    createdAt: now,
    updatedAt: now,
  };

  order.status = 'Return Initiated';
  order.updatedAt = now;
  order.statusHistory.push({
    id: `sh-${Date.now()}`,
    orderId: order.id,
    previousStatus: order.status,
    newStatus: 'Return Initiated',
    timestamp: now,
    updatedBy: auth.user.fullName,
    updatedByRole: auth.user.role,
    remarks: `Return initiated: ${ret.reason}`,
    location: order.branchName,
  });

  db.returns.unshift(ret);
  saveDb(db);
  return NextResponse.json({ returnOrder: ret }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = authenticateRequest(req, 'returns');
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const db = getDb();
  const ret = db.returns.find((r) => r.id === body.id);
  if (!ret) return NextResponse.json({ error: 'Return record not found' }, { status: 404 });

  const now = new Date().toISOString();
  if (body.status) {
    ret.status = body.status;
  }

  // Inspection & Restock Gate: Never increase inventory before product is returned to branch & inspected!
  if (body.action === 'inspect') {
    if (!['Super Admin', 'Admin', 'Manager', 'Delivery Manager'].includes(auth.user.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Only Manager/Admin/Delivery Manager can approve return inspection.' },
        { status: 403 }
      );
    }
    const result = body.inspectionResult as ReturnOrder['inspectionResult'];
    if (!result) {
      return NextResponse.json({ error: 'Inspection result is required' }, { status: 400 });
    }
    ret.inspectionResult = result;
    ret.approvedBy = auth.user.fullName;
    ret.status = 'Inspected';
    ret.inventoryRestocked = result === 'Approved for Restock';
    ret.paymentAdjusted = Boolean(body.paymentAdjusted ?? true);
    if (body.remarks) ret.remarks = String(body.remarks).slice(0, 250);

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      action: 'RETURN_INSPECTION',
      entityType: 'ReturnOrder',
      entityId: ret.returnNumber,
      actorName: auth.user.fullName,
      actorRole: auth.user.role,
      branchName: ret.branchName,
      details: `Inspection: ${result}, Inventory Restocked: ${ret.inventoryRestocked}`,
      timestamp: now,
    });
  }

  ret.updatedAt = now;
  saveDb(db);
  return NextResponse.json({ returnOrder: ret });
}
