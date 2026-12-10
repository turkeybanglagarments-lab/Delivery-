import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, sanitizeImageDataUrl } from '@/lib/server/auth';
import { getDb, saveDb } from '@/lib/server/db';
import { ALL_DELIVERY_STATUSES, canTransitionStatus, hasModuleAccess } from '@/lib/permissions';
import { DeliveryStatus, FailedReason, PaymentMethod } from '@/lib/types';
import { sanitizeCustomerLocation } from '@/lib/location-utils';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = authenticateRequest(req, 'orders');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const db = getDb();
  const order = db.orders.find((o) => o.id === id || o.deliveryOrderId === id);
  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  if (
    auth.user.role === 'Delivery Person' &&
    order.riderName?.toLowerCase() !== auth.user.fullName.toLowerCase()
  ) {
    return NextResponse.json(
      { error: 'Forbidden: Order is not assigned to you.' },
      { status: 403 }
    );
  }

  return NextResponse.json({ order });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = authenticateRequest(req, 'orders');
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const db = getDb();
  const order = db.orders.find((o) => o.id === id || o.deliveryOrderId === id);
  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || '');
  const now = new Date().toISOString();

  if (action === 'update_status') {
    if (!hasModuleAccess(auth.user.role, 'update_status')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const nextStatus = body.newStatus as DeliveryStatus;
    if (!ALL_DELIVERY_STATUSES.includes(nextStatus)) {
      return NextResponse.json({ error: 'Invalid delivery status' }, { status: 400 });
    }
    if (!canTransitionStatus(auth.user.role, nextStatus)) {
      return NextResponse.json(
        { error: `Role ${auth.user.role} is not authorized to set status ${nextStatus}` },
        { status: 403 }
      );
    }

    const previousStatus = order.status;
    order.status = nextStatus;
    order.updatedAt = now;
    if (body.riderId) {
      const rider = db.riders.find((r) => r.id === body.riderId);
      if (rider) {
        order.riderId = rider.id;
        order.riderName = rider.name;
      }
    }
    if (body.courierId) {
      const courier = db.couriers.find((c) => c.id === body.courierId);
      if (courier) {
        order.courierId = courier.id;
        order.courierName = courier.name;
      }
    }

    order.statusHistory.push({
      id: `sh-${Date.now()}`,
      orderId: order.id,
      previousStatus,
      newStatus: nextStatus,
      timestamp: now,
      updatedBy: auth.user.fullName,
      updatedByRole: auth.user.role,
      remarks: String(body.remarks || `Updated to ${nextStatus}`).slice(0, 250),
      location: body.location ? String(body.location).slice(0, 120) : order.branchName,
    });

    if (nextStatus === 'Delivery Failed' || nextStatus === 'Return Initiated') {
      const existingRet = db.returns.find((r) => r.orderId === order.id);
      if (!existingRet) {
        db.returns.unshift({
          id: `ret-${Date.now()}`,
          returnNumber: `RET-2025-${String(db.returns.length + 15).padStart(3, '0')}`,
          orderId: order.id,
          deliveryOrderId: order.deliveryOrderId,
          customerName: order.customerName,
          branchName: order.branchName,
          reason: (body.failedReason as FailedReason) || 'Customer Not Available',
          returnQuantity: order.quantity,
          condition: 'Intact',
          status: nextStatus === 'Return Initiated' ? 'Return Initiated' : 'Delivery Failed',
          inventoryRestocked: false,
          paymentAdjusted: false,
          remarks: String(body.remarks || 'Logged from delivery workflow').slice(0, 250),
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    db.notifications.unshift({
      id: `ntf-${Date.now()}`,
      event: nextStatus,
      titleEn: `${order.deliveryOrderId} · ${nextStatus}`,
      titleBn: `${order.deliveryOrderId} · ${nextStatus}`,
      messageEn: `Shipment ${order.trackingNumber} updated from ${previousStatus} to ${nextStatus}.`,
      messageBn: `শিপমেন্ট ${order.trackingNumber} ${previousStatus} থেকে ${nextStatus}-এ আপডেট হয়েছে।`,
      channel: 'In-App',
      orderId: order.id,
      read: false,
      createdAt: now,
    });

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      action: 'STATUS_CHANGE',
      entityType: 'DeliveryOrder',
      entityId: order.deliveryOrderId,
      actorName: auth.user.fullName,
      actorRole: auth.user.role,
      branchName: order.branchName,
      details: `${previousStatus} -> ${nextStatus}`,
      timestamp: now,
    });

    saveDb(db);
    return NextResponse.json({ order });
  }

  if (action === 'update_customer_location') {
    const locationPayload = sanitizeCustomerLocation(
      {
        lat: body.lat ?? body.customerLocation?.lat,
        lng: body.lng ?? body.customerLocation?.lng,
        accuracyMeters: body.accuracyMeters ?? body.customerLocation?.accuracyMeters,
        source: body.source ?? body.customerLocation?.source ?? 'Customer Live GPS',
        liveSharingEnabled:
          body.liveSharingEnabled ?? body.customerLocation?.liveSharingEnabled ?? true,
        shareNote: body.shareNote ?? body.customerLocation?.shareNote,
      },
      now
    );

    if (!locationPayload) {
      return NextResponse.json(
        { error: 'Valid latitude and longitude are required for customer live location.' },
        { status: 400 }
      );
    }

    order.customerLocation = locationPayload;
    order.updatedAt = now;
    order.statusHistory.push({
      id: `sh-${Date.now()}`,
      orderId: order.id,
      previousStatus: order.status,
      newStatus: order.status,
      timestamp: now,
      updatedBy: auth.user.fullName,
      updatedByRole: auth.user.role,
      remarks: `Customer live location pinned (${locationPayload.source}): ${locationPayload.lat.toFixed(
        5
      )}, ${locationPayload.lng.toFixed(5)}`,
      location: `${locationPayload.lat.toFixed(5)}, ${locationPayload.lng.toFixed(5)}`,
    });

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      action: 'UPDATE_CUSTOMER_LOCATION',
      entityType: 'DeliveryOrder',
      entityId: order.deliveryOrderId,
      actorName: auth.user.fullName,
      actorRole: auth.user.role,
      branchName: order.branchName,
      details: `${locationPayload.source} -> ${locationPayload.lat}, ${locationPayload.lng}`,
      timestamp: now,
    });

    saveDb(db);
    return NextResponse.json({ order });
  }

  if (action === 'create_shipment') {
    if (!hasModuleAccess(auth.user.role, 'shipments')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const courier = db.couriers.find((c) => c.id === body.courierId) || db.couriers[0];
    const courierId = courier?.id || 'cour-direct';
    const courierName = courier?.name || 'Direct Dispatch';
    const rider = db.riders.find((r) => r.id === body.riderId);
    const trackingNumber =
      String(body.trackingNumber || '').trim() ||
      `TRK-${Math.floor(785000 + Math.random() * 9000)}`;
    const shipmentNumber = `SHP-2025-${Math.floor(1000 + Math.random() * 9000)}`;
    const pkgInput = Array.isArray(body.packages) ? body.packages : [];
    const packages = pkgInput.length
      ? pkgInput.map((p: Record<string, unknown>, idx: number) => ({
          id: `pkg-${Date.now()}-${idx}`,
          packageNumber: String(p.packageNumber || `PKG-${idx + 1}`).slice(0, 30),
          weightKg: Math.max(0.1, Number(p.weightKg) || 1),
          dimensionsCm: String(p.dimensionsCm || '30x25x15').slice(0, 30),
          quantity: Math.max(1, Number(p.quantity) || 1),
        }))
      : [
          {
            id: `pkg-${Date.now()}`,
            packageNumber: `PKG-${order.shipments.length + 1}`,
            weightKg: Math.max(0.5, Number(body.weightKg) || 2.5),
            dimensionsCm: String(body.dimensionsCm || '40x30x20').slice(0, 30),
            quantity: order.quantity,
          },
        ];

    const trackingUrl = courier?.trackingUrlTemplate
      ? courier.trackingUrlTemplate.replace('{tracking}', encodeURIComponent(trackingNumber))
      : undefined;

    order.shipments.push({
      id: `shp-${Date.now()}`,
      shipmentNumber,
      orderId: order.id,
      courierId,
      courierName,
      riderId: rider?.id,
      riderName: rider?.name,
      trackingNumber,
      shipmentDate: now,
      expectedDeliveryDate: String(body.expectedDeliveryDate || order.expectedDeliveryDate),
      status: 'Packed',
      isPartial: Boolean(body.isPartial),
      packages,
      trackingUrl,
    });
    order.trackingNumber = trackingNumber;
    order.courierId = courierId;
    order.courierName = courierName;
    if (rider) {
      order.riderId = rider.id;
      order.riderName = rider.name;
    }
    order.updatedAt = now;

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      action: 'CREATE_SHIPMENT',
      entityType: 'Shipment',
      entityId: shipmentNumber,
      actorName: auth.user.fullName,
      actorRole: auth.user.role,
      branchName: order.branchName,
      details: `Added ${shipmentNumber} (${packages.length} packages) via ${courierName}`,
      timestamp: now,
    });

    saveDb(db);
    return NextResponse.json({ order });
  }

  if (action === 'submit_pod') {
    if (!hasModuleAccess(auth.user.role, 'proof')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const receiverName =
      String(body.receiverName || order.customerName || '').trim().slice(0, 120);
    const receiverMobile = String(body.receiverMobile || '').trim().slice(0, 24);
    const signatureDataUrl = sanitizeImageDataUrl(body.signatureDataUrl);
    const photoDataUrl = sanitizeImageDataUrl(body.photoDataUrl);

    if (!receiverName || (!photoDataUrl && !signatureDataUrl)) {
      return NextResponse.json(
        { error: 'Receiver name and delivery proof image or signature are required.' },
        { status: 400 }
      );
    }

    const paymentCollected = Math.max(0, Number(body.paymentCollected) || 0);
    const paymentMethod = (body.paymentMethod as PaymentMethod) || 'Cash';
    const gpsString = body.gpsLocation ? String(body.gpsLocation).slice(0, 80) : undefined;

    order.proofOfDelivery = {
      id: `pod-${Date.now()}`,
      orderId: order.id,
      receiverName,
      receiverMobile: receiverMobile || order.customerMobile,
      deliveredQuantity: Math.max(1, Number(body.deliveredQuantity) || order.quantity),
      deliveredAt: now,
      gpsLocation: gpsString,
      paymentCollected,
      paymentMethod,
      signatureDataUrl,
      photoDataUrl,
      remarks: String(body.remarks || 'Delivered with verified POD').slice(0, 250),
      submittedBy: auth.user.fullName,
    };

    const prevStatus = order.status;
    order.status =
      order.proofOfDelivery.deliveredQuantity < order.quantity
        ? 'Partial Delivery'
        : 'Delivered';
    order.paidAmount += paymentCollected;
    order.dueAmount = Math.max(0, order.orderAmount - order.paidAmount);
    order.updatedAt = now;

    // Update assigned rider's delivery stats & latest live GPS if coordinates were captured
    if (order.riderId) {
      const rider = db.riders.find((r) => r.id === order.riderId);
      if (rider) {
        if (prevStatus !== 'Delivered') {
          rider.totalDelivered += 1;
          rider.codCollectedToday += paymentCollected;
        }
        if (gpsString && gpsString.includes(',')) {
          const [latStr, lngStr] = gpsString.split(',').map((v) => v.trim());
          const lat = Number(latStr);
          const lng = Number(lngStr);
          if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
            rider.currentLocation = {
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
              source: 'Rider Live GPS',
              updatedAt: now,
              liveTrackingEnabled: true,
              note: `Completed ${order.deliveryOrderId}`,
            };
          }
        }
      }
    }

    order.statusHistory.push({
      id: `sh-${Date.now()}`,
      orderId: order.id,
      previousStatus: prevStatus,
      newStatus: order.status,
      timestamp: now,
      updatedBy: auth.user.fullName,
      updatedByRole: auth.user.role,
      remarks: `POD captured from ${receiverName}. Collected ৳${paymentCollected} (${paymentMethod})`,
      location: gpsString || order.branchName,
    });

    if (paymentCollected > 0) {
      db.codCollections.unshift({
        id: `cod-${Date.now()}`,
        receiptNumber: `RCP-TBG-${9000 + db.codCollections.length + 1}`,
        orderId: order.id,
        deliveryOrderId: order.deliveryOrderId,
        customerName: order.customerName,
        collectedByType: auth.user.role === 'Delivery Person' ? 'Rider' : 'Courier',
        collectedByName: auth.user.fullName,
        branchName: order.branchName,
        expectedCod: order.codAmount,
        collectedAmount: paymentCollected,
        paymentMethod,
        courierCharge: order.actualCourierCost,
        returnCharge: 0,
        otherCharges: 0,
        expectedSettlement: Math.max(0, paymentCollected - order.actualCourierCost),
        actualSettlement: 0,
        difference: Math.max(0, paymentCollected - order.actualCourierCost),
        status: 'Settlement Pending',
        createdAt: now,
        remarks: `Auto-logged from POD ${order.deliveryOrderId}`,
      });
    }

    db.notifications.unshift({
      id: `ntf-${Date.now()}`,
      event: 'Delivery Completed',
      titleEn: `${order.deliveryOrderId} Delivered`,
      titleBn: `${order.deliveryOrderId} ডেলিভারি সম্পন্ন`,
      messageEn: `Completed by ${order.riderName || auth.user.fullName} with proof photo. COD ৳${paymentCollected} (${paymentMethod}).`,
      messageBn: `${order.riderName || auth.user.fullName} ডেলিভারি প্রুফসহ সম্পন্ন করেছেন।`,
      channel: 'WhatsApp',
      orderId: order.id,
      read: false,
      createdAt: now,
    });

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      action: 'SUBMIT_POD',
      entityType: 'ProofOfDelivery',
      entityId: order.deliveryOrderId,
      actorName: auth.user.fullName,
      actorRole: auth.user.role,
      branchName: order.branchName,
      details: `Receiver: ${receiverName}, Collected: ৳${paymentCollected}`,
      timestamp: now,
    });

    saveDb(db);
    return NextResponse.json({ order });
  }

  return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
}
