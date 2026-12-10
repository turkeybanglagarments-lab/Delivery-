import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/server/db';
import { checkRateLimit } from '@/lib/server/auth';
import { sanitizeCustomerLocation } from '@/lib/location-utils';

function buildPublicTrackingPayload(
  db: ReturnType<typeof getDb>,
  match: ReturnType<typeof getDb>['orders'][number]
) {
  const assignedRider = match.riderId
    ? db.riders.find((r) => r.id === match.riderId)
    : undefined;
  const riderLoc = assignedRider?.currentLocation;

  return {
    deliveryOrderId: match.deliveryOrderId,
    trackingNumber: match.trackingNumber,
    orderStatus: match.status,
    courierName: match.courierName,
    branchName: match.branchName,
    expectedDeliveryDate: match.expectedDeliveryDate,
    areaZone: match.areaZone,
    customerLocation: match.customerLocation || null,
    riderLocation: riderLoc
      ? {
          lat: riderLoc.lat,
          lng: riderLoc.lng,
          updatedAt: riderLoc.updatedAt,
          riderName: assignedRider!.name.split(' ')[0],
          vehicleType: assignedRider!.vehicleType,
          liveTrackingEnabled: riderLoc.liveTrackingEnabled,
        }
      : null,
    deliveredConfirmation:
      match.status === 'Delivered'
        ? {
            deliveredAt: match.proofOfDelivery?.deliveredAt || match.updatedAt,
            receiverName: match.proofOfDelivery?.receiverName || match.customerName,
          }
        : null,
    timeline: match.statusHistory.map((ev) => ({
      status: ev.newStatus,
      timestamp: ev.timestamp,
      location: ev.location || match.branchName,
      remarks: ev.remarks,
    })),
  };
}

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`public-track:${ip}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const q = String(req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
  if (!q || q.length < 4) {
    return NextResponse.json(
      { error: 'Enter a valid Order Number, Tracking Number, or Verified Mobile.' },
      { status: 400 }
    );
  }

  const db = getDb();
  const normalizedQ = q.replace(/[^a-z0-9]/g, '');

  const match = db.orders.find(
    (o) =>
      o.deliveryOrderId.toLowerCase() === q ||
      o.trackingNumber.toLowerCase() === q ||
      o.customerMobile.replace(/[^0-9]/g, '') === normalizedQ
  );

  if (!match) {
    return NextResponse.json({ error: 'No matching shipment found.' }, { status: 404 });
  }

  // Public portal strictly redacts internal wholesale costs, supplier info, salary, accounting & other customers
  return NextResponse.json({
    tracking: buildPublicTrackingPayload(db, match),
  });
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`public-track-loc:${ip}`, 20, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const body = await req.json().catch(() => ({}));
  const query = String(body.trackingNumber || body.deliveryOrderId || body.query || '')
    .trim()
    .toLowerCase();

  if (!query || query.length < 4) {
    return NextResponse.json(
      { error: 'Valid Tracking Number or Order ID is required.' },
      { status: 400 }
    );
  }

  const db = getDb();
  const match = db.orders.find(
    (o) =>
      o.trackingNumber.toLowerCase() === query ||
      o.deliveryOrderId.toLowerCase() === query
  );

  if (!match) {
    return NextResponse.json({ error: 'Matching parcel not found.' }, { status: 404 });
  }

  const now = new Date().toISOString();
  const loc = sanitizeCustomerLocation(
    {
      lat: body.lat,
      lng: body.lng,
      accuracyMeters: body.accuracyMeters,
      source: 'Customer Live GPS',
      liveSharingEnabled: body.liveSharingEnabled !== false,
      shareNote: body.shareNote || 'Shared by Customer via Tracking Portal',
    },
    now
  );

  if (!loc) {
    return NextResponse.json(
      { error: 'Valid GPS coordinates (lat, lng) are required.' },
      { status: 400 }
    );
  }

  match.customerLocation = loc;
  match.updatedAt = now;
  match.statusHistory.push({
    id: `sh-${Date.now()}`,
    orderId: match.id,
    previousStatus: match.status,
    newStatus: match.status,
    timestamp: now,
    updatedBy: match.customerName,
    updatedByRole: 'Delivery Person',
    remarks: `Customer shared live GPS location (${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)})`,
    location: `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`,
  });

  db.notifications.unshift({
    id: `ntf-${Date.now()}`,
    event: 'Customer Live Location',
    titleEn: `Live GPS Updated · ${match.deliveryOrderId}`,
    titleBn: `কাস্টমার লাইভ লোকেশন আপডেট · ${match.deliveryOrderId}`,
    messageEn: `${match.customerName} shared live location (${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}).`,
    messageBn: `${match.customerName} পার্সেলের জন্য লাইভ GPS লোকেশন শেয়ার করেছেন।`,
    channel: 'In-App',
    orderId: match.id,
    read: false,
    createdAt: now,
  });

  saveDb(db);
  return NextResponse.json({
    tracking: buildPublicTrackingPayload(db, match),
  });
}
