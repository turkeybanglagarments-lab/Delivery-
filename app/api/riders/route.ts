import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';
import { getDb, saveDb } from '@/lib/server/db';
import { sanitizeRiderLocation } from '@/lib/location-utils';

export async function GET(req: NextRequest) {
  const auth = authenticateRequest(req, 'tracking');
  if ('error' in auth) return auth.error;
  const db = getDb();
  return NextResponse.json({ riders: db.riders });
}

export async function POST(req: NextRequest) {
  const auth = authenticateRequest(req, 'riders');
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const name = String(body.name || '').trim().slice(0, 100);
  const mobile = String(body.mobile || '').trim().slice(0, 24);
  if (!name || !mobile) {
    return NextResponse.json({ error: 'Rider name and mobile are required' }, { status: 400 });
  }

  const db = getDb();
  const branch = db.branches.find((b) => b.id === body.branchId) || db.branches[0];
  const newRider = {
    id: `rdr-${Date.now()}`,
    employeeId: String(body.employeeId || `TBG-RDR-${101 + db.riders.length}`).slice(0, 30),
    name,
    mobile,
    whatsappNumber: String(body.whatsappNumber || mobile).slice(0, 24),
    branchId: branch.id,
    branchName: branch.name,
    assignedArea: String(body.assignedArea || branch.zone).slice(0, 150),
    vehicleType: (body.vehicleType || 'Motorbike') as 'Motorbike' | 'Delivery Van' | 'Covered Truck' | 'Cycle',
    vehicleNumber: String(body.vehicleNumber || 'DHAKA-METRO-00').slice(0, 40),
    licenseNumber: String(body.licenseNumber || 'DL-PENDING').slice(0, 40),
    active: true,
    totalDelivered: 0,
    codCollectedToday: 0,
  };
  db.riders.push(newRider);
  saveDb(db);
  return NextResponse.json({ rider: newRider }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = authenticateRequest(req, 'tracking');
  if ('error' in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const db = getDb();

  let rider = db.riders.find((r) => r.id === body.id);
  if (!rider && (body.self || auth.user.role === 'Delivery Person')) {
    const account = db.users.find((u) => u.id === auth.user.sub);
    const uName = auth.user.fullName.toLowerCase();
    const uMobile = (account?.mobile || '').replace(/[^0-9]/g, '');
    rider =
      db.riders.find(
        (r) =>
          r.name.toLowerCase() === uName ||
          (uMobile && r.mobile.replace(/[^0-9]/g, '') === uMobile)
      ) || db.riders[0];
  }

  if (!rider) {
    return NextResponse.json({ error: 'Rider not found' }, { status: 404 });
  }

  const isManagerOrAdmin = ['Super Admin', 'Admin', 'Manager', 'Delivery Manager'].includes(
    auth.user.role
  );

  if (body.action === 'update_location' || body.lat !== undefined || body.currentLocation) {
    if (!isManagerOrAdmin && auth.user.role !== 'Delivery Person') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const now = new Date().toISOString();
    const loc = sanitizeRiderLocation(
      {
        lat: body.lat ?? body.currentLocation?.lat,
        lng: body.lng ?? body.currentLocation?.lng,
        accuracyMeters: body.accuracyMeters ?? body.currentLocation?.accuracyMeters,
        speedKmh: body.speedKmh ?? body.currentLocation?.speedKmh,
        source: body.source ?? body.currentLocation?.source ?? 'Rider Live GPS',
        liveTrackingEnabled:
          body.liveTrackingEnabled ?? body.currentLocation?.liveTrackingEnabled ?? true,
        note: body.note ?? body.currentLocation?.note,
      },
      now
    );

    if (!loc) {
      return NextResponse.json(
        { error: 'Valid latitude and longitude are required for rider live location.' },
        { status: 400 }
      );
    }

    rider.currentLocation = loc;
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      action: 'RIDER_LIVE_LOCATION',
      entityType: 'Rider',
      entityId: rider.employeeId,
      actorName: auth.user.fullName,
      actorRole: auth.user.role,
      branchName: rider.branchName,
      details: `${rider.name} (${loc.source}) -> ${loc.lat}, ${loc.lng}`,
      timestamp: now,
    });
    saveDb(db);
    return NextResponse.json({ rider });
  }

  if (!isManagerOrAdmin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (typeof body.active === 'boolean') rider.active = body.active;
  if (body.assignedArea) rider.assignedArea = String(body.assignedArea).slice(0, 150);
  saveDb(db);
  return NextResponse.json({ rider });
}
