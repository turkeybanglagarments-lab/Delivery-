import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';
import { getDb, saveDb } from '@/lib/server/db';
import { DeliveryOrder } from '@/lib/types';
import { sanitizeCustomerLocation } from '@/lib/location-utils';

export async function GET(req: NextRequest) {
  const auth = authenticateRequest(req, 'orders');
  if ('error' in auth) return auth.error;

  const db = getDb();
  const { user } = auth;
  const branchParam = req.nextUrl.searchParams.get('branchId');

  let orders = db.orders;

  // Riders must only see their assigned deliveries
  if (user.role === 'Delivery Person') {
    const riderRecord = db.riders.find(
      (r) =>
        r.name.toLowerCase() === user.fullName.toLowerCase() ||
        r.mobile === user.username
    );
    orders = orders.filter(
      (o) =>
        (riderRecord && o.riderId === riderRecord.id) ||
        o.riderName?.toLowerCase() === user.fullName.toLowerCase()
    );
  } else if (
    branchParam &&
    branchParam !== 'all'
  ) {
    orders = orders.filter((o) => o.branchId === branchParam);
  }

  return NextResponse.json({
    orders,
    branches: db.branches,
  });
}

export async function POST(req: NextRequest) {
  const auth = authenticateRequest(req, 'create_order');
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const customerName = String(body.customerName || '').trim().slice(0, 120);
  const customerMobile = String(body.customerMobile || '').trim().slice(0, 24);
  const deliveryAddress = String(body.deliveryAddress || '').trim().slice(0, 300);
  const productName = String(body.productName || '').trim().slice(0, 180);

  if (!customerName || !customerMobile || !deliveryAddress || !productName) {
    return NextResponse.json(
      { error: 'Customer name, mobile, address, and product name are required.' },
      { status: 400 }
    );
  }

  const db = getDb();
  const now = new Date().toISOString();
  const branch =
    db.branches.find((b) => b.id === body.branchId) || db.branches[0];
  const courier = db.couriers.find((c) => c.id === body.courierId);
  const rider = db.riders.find((r) => r.id === body.riderId);

  const qty = Math.max(1, Number(body.quantity) || 1);
  const orderAmount = Math.max(0, Number(body.orderAmount) || 0);
  const paidAmount = Math.max(0, Math.min(orderAmount, Number(body.paidAmount) || 0));
  const dueAmount = Math.max(0, orderAmount - paidAmount);
  const codAmount =
    body.codAmount !== undefined ? Math.max(0, Number(body.codAmount) || 0) : dueAmount;
  const deliveryCharge = Math.max(0, Number(body.deliveryCharge) || 80);
  const actualCourierCost = Math.max(
    0,
    Number(body.actualCourierCost) || courier?.deliveryCharge || 60
  );

  const nextSeq = String(db.orders.length + 1).padStart(3, '0');
  const orderId = `ord-${Date.now()}`;
  const deliveryOrderId = `DLV-2025-${nextSeq}`;
  const trackingNumber = `TRK-${Math.floor(784550 + Math.random() * 9000)}`;

  const newOrder: DeliveryOrder = {
    id: orderId,
    deliveryOrderId,
    salesInvoiceNumber:
      String(body.salesInvoiceNumber || `INV-TBG-${88400 + db.orders.length + 1}`).slice(0, 50),
    referenceOrderNo:
      String(body.referenceOrderNo || `TBG-ORD-${66120 + db.orders.length + 1}`).slice(0, 50),
    onlineOrderId: body.onlineOrderId ? String(body.onlineOrderId).slice(0, 50) : undefined,
    customerName,
    customerCode: String(body.customerCode || `CUST-${1300 + db.orders.length + 1}`).slice(0, 40),
    customerMobile,
    whatsappNumber: body.whatsappNumber ? String(body.whatsappNumber).slice(0, 24) : undefined,
    deliveryAddress,
    areaZone: String(body.areaZone || branch.zone).slice(0, 100),
    customerLocation: sanitizeCustomerLocation(body.customerLocation, now),
    branchId: branch.id,
    branchName: branch.name,
    productName,
    productCode: String(body.productCode || 'TBG-SKU-01').slice(0, 40),
    quantity: qty,
    unit: String(body.unit || 'Pcs').slice(0, 20),
    orderAmount,
    paidAmount,
    dueAmount,
    codAmount,
    deliveryCharge,
    actualCourierCost,
    deliveryMethod:
      body.deliveryMethod === 'Courier' || body.deliveryMethod === 'Pickup'
        ? body.deliveryMethod
        : 'Own Rider',
    courierId: courier?.id,
    courierName: courier?.name || (rider ? `Own Rider · ${branch.name}` : 'Own Fleet'),
    riderId: rider?.id,
    riderName: rider?.name,
    trackingNumber,
    expectedDeliveryDate:
      body.expectedDeliveryDate ||
      new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    createdAt: now,
    updatedAt: now,
    status: rider ? 'Assigned' : 'New',
    remarks: String(body.remarks || '').slice(0, 300),
    isSampleData: db.settings.sampleDataMode,
    shipments: [],
    statusHistory: [
      {
        id: `sh-${Date.now()}`,
        orderId,
        previousStatus: null,
        newStatus: rider ? 'Assigned' : 'New',
        timestamp: now,
        updatedBy: auth.user.fullName,
        updatedByRole: auth.user.role,
        remarks: rider ? `Created & assigned to ${rider.name}` : 'Delivery order created',
        location: branch.name,
      },
    ],
  };

  db.orders.unshift(newOrder);
  db.notifications.unshift({
    id: `ntf-${Date.now()}`,
    event: 'Order Confirmed',
    titleEn: `New Order ${deliveryOrderId}`,
    titleBn: `নতুন অর্ডার ${deliveryOrderId}`,
    messageEn: `Delivery order for ${customerName} (${productName}) created.`,
    messageBn: `${customerName}-এর জন্য ডেলিভারি অর্ডার তৈরি করা হয়েছে।`,
    channel: 'In-App',
    orderId,
    read: false,
    createdAt: now,
  });
  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    action: 'CREATE_DELIVERY_ORDER',
    entityType: 'DeliveryOrder',
    entityId: deliveryOrderId,
    actorName: auth.user.fullName,
    actorRole: auth.user.role,
    branchName: branch.name,
    details: `Created ${deliveryOrderId} for ${customerName}, COD ৳${codAmount}`,
    timestamp: now,
  });
  saveDb(db);

  return NextResponse.json({ order: newOrder }, { status: 201 });
}
