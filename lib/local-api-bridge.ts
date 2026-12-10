import {
  createCleanEmptyDb,
  getDefaultBranches,
  StoredCourierRecord,
  StoredUserRecord,
  TbgDatabase,
} from './sample-seed';
import { computeReportsPayload } from './reports-utils';
import {
  ALL_DELIVERY_STATUSES,
  AppModule,
  canTransitionStatus,
  hasModuleAccess,
} from './permissions';
import {
  CourierCompany,
  DeliveryOrder,
  DeliveryStatus,
  FailedReason,
  PaymentMethod,
  ReturnOrder,
  UserAccount,
  UserRole,
} from './types';
import { sanitizeCustomerLocation, sanitizeRiderLocation } from './location-utils';

const STORAGE_KEY = 'tbg_standalone_apk_db_v1';
const CLEANUP_FLAG_KEY = 'tbg_sample_data_purged_v1';
let bridgeInstalled = false;

function loadLocalDb(): TbgDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TbgDatabase;
      if (!localStorage.getItem(CLEANUP_FLAG_KEY)) {
        const clean = createCleanEmptyDb();
        clean.bootstrapped = parsed.bootstrapped;
        clean.users = parsed.users || [];
        clean.branches = parsed.branches?.length ? parsed.branches : getDefaultBranches();
        clean.loginActivity = parsed.loginActivity || [];
        clean.settings = {
          ...clean.settings,
          ...parsed.settings,
          sampleDataMode: false,
          lastSyncTime: new Date().toISOString(),
        };
        saveLocalDb(clean);
        localStorage.setItem(CLEANUP_FLAG_KEY, '1');
        return clean;
      }
      return parsed;
    }
  } catch {
    // Fallback to clean empty db
  }
  const initial = createCleanEmptyDb();
  saveLocalDb(initial);
  try {
    localStorage.setItem(CLEANUP_FLAG_KEY, '1');
  } catch {
    // Ignore storage error
  }
  return initial;
}

function saveLocalDb(db: TbgDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota issues
  }
}

function jsonResp(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sanitizeUser(u: StoredUserRecord): UserAccount {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    mobile: u.mobile,
    fullName: u.fullName,
    role: u.role,
    branchId: u.branchId,
    branchName: u.branchName,
    active: u.active,
    biometricEnrolled: u.biometricEnrolled,
    lastLoginAt: u.lastLoginAt,
  };
}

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

function sanitizeImageDataUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return undefined;
  }
  if (trimmed.length > 2_000_000) return undefined;
  return trimmed;
}

function randomHex(bytesLen = 12): string {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashLocalPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder().encode(`${salt}:${password}:TBG_LOCAL_V1`);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function makeLocalToken(user: UserAccount, type: 'access' | 'refresh'): string {
  const payload = {
    sub: user.id,
    role: user.role,
    branchId: user.branchId,
    type,
    exp: Date.now() + (type === 'access' ? 15 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000),
  };
  return `local.${btoa(JSON.stringify(payload))}.apk`;
}

function parseAuth(reqHeaders: HeadersInit | undefined, db: TbgDatabase, requiredModule?: AppModule): { user: StoredUserRecord } | { error: Response } {
  let authHeader = '';
  if (reqHeaders instanceof Headers) {
    authHeader = reqHeaders.get('Authorization') || reqHeaders.get('authorization') || '';
  } else if (Array.isArray(reqHeaders)) {
    const found = reqHeaders.find(([k]) => k.toLowerCase() === 'authorization');
    authHeader = found ? found[1] : '';
  } else if (reqHeaders && typeof reqHeaders === 'object') {
    const rec = reqHeaders as Record<string, string>;
    authHeader = rec.Authorization || rec.authorization || '';
  }

  if (!authHeader.startsWith('Bearer ')) {
    return { error: jsonResp({ error: 'Unauthorized: Missing bearer token' }, 401) };
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { error: jsonResp({ error: 'Unauthorized: Invalid token' }, 401) };
  }
  try {
    const payload = JSON.parse(atob(parts[1])) as { sub: string; exp: number; type: string };
    if (!payload || payload.exp < Date.now()) {
      return { error: jsonResp({ error: 'Unauthorized: Session expired' }, 401) };
    }
    const user = db.users.find((u) => u.id === payload.sub && u.active);
    if (!user) {
      return { error: jsonResp({ error: 'Unauthorized: User not found' }, 401) };
    }
    if (requiredModule && !hasModuleAccess(user.role, requiredModule)) {
      return { error: jsonResp({ error: `Forbidden: ${user.role} lacks ${requiredModule} access.` }, 403) };
    }
    return { user };
  } catch {
    return { error: jsonResp({ error: 'Unauthorized: Corrupted token' }, 401) };
  }
}

async function handleLocalApiRequest(
  urlObj: URL,
  init: RequestInit | undefined
): Promise<Response> {
  const method = (init?.method || 'GET').toUpperCase();
  const pathname = urlObj.pathname;
  const db = loadLocalDb();

  let body: Record<string, unknown> = {};
  if (typeof init?.body === 'string' && init.body) {
    try {
      body = JSON.parse(init.body) as Record<string, unknown>;
    } catch {
      body = {};
    }
  }

  // 1. Bootstrap
  if (pathname === '/api/auth/bootstrap') {
    if (method === 'GET') {
      return jsonResp({
        needsBootstrap: !db.bootstrapped,
        bootstrapped: db.bootstrapped,
        availableRoles: [
          'Super Admin',
          'Admin',
          'Manager',
          'Delivery Manager',
          'Accounts Officer',
          'Delivery Person',
        ] as UserRole[],
      });
    }
    if (method === 'POST') {
      if (db.bootstrapped && db.users.length > 0) {
        return jsonResp({ error: 'Workspace already initialized.' }, 409);
      }
      const password = String(body.password || '');
      const fullName = String(body.fullName || 'Rahim Ahmed').trim().slice(0, 80);
      const username = String(body.username || 'rahim.admin').trim().toLowerCase().slice(0, 40);
      if (password.length < 6) {
        return jsonResp({ error: 'Password must be at least 6 characters.' }, 400);
      }

      const now = new Date().toISOString();
      const mkUser = async (
        id: string,
        uname: string,
        email: string,
        mobile: string,
        fname: string,
        role: UserRole,
        branchId: string,
        branchName: string
      ): Promise<StoredUserRecord> => {
        const salt = randomHex(12);
        const hash = await hashLocalPassword(password, salt);
        return {
          id,
          username: uname,
          email,
          mobile,
          fullName: fname,
          role,
          branchId,
          branchName,
          active: true,
          biometricEnrolled: false,
          passwordHash: hash,
          passwordSalt: salt,
          lastLoginAt: id === 'usr-super' ? now : undefined,
        };
      };

      const superAdmin = await mkUser(
        'usr-super',
        username,
        'superadmin@turkeybangla.local',
        '01700000001',
        fullName,
        'Super Admin',
        'br-dhaka',
        'Dhaka Branch'
      );

      const newUsers: StoredUserRecord[] = [superAdmin];
      if (body.includeSampleRoles !== false) {
        newUsers.push(
          await mkUser('usr-admin', 'admin.tbg', 'admin@turkeybangla.local', '01700000002', 'Tariqul Islam', 'Admin', 'br-dhaka', 'Dhaka Branch'),
          await mkUser('usr-manager', 'manager.tbg', 'manager@turkeybangla.local', '01700000003', 'Nusrat Jahan', 'Manager', 'br-gazipur', 'Gazipur Factory Hub'),
          await mkUser('usr-dm', 'delivery.mgr', 'dispatch@turkeybangla.local', '01700000004', 'Mahbubur Rahman', 'Delivery Manager', 'br-dhaka', 'Dhaka Branch'),
          await mkUser('usr-acc', 'accounts.tbg', 'accounts@turkeybangla.local', '01700000005', 'Farzana Yasmin', 'Accounts Officer', 'br-dhaka', 'Dhaka Branch'),
          await mkUser('usr-rider', 'rider.kamrul', 'kamrul.rider@turkeybangla.local', '01711-000101', 'Kamrul Hasan', 'Delivery Person', 'br-dhaka', 'Dhaka Branch')
        );
      }

      db.users = newUsers;
      db.bootstrapped = true;
      db.loginActivity.unshift({
        id: `log-${Date.now()}`,
        username: superAdmin.username,
        role: superAdmin.role,
        deviceLabel: String(body.deviceLabel || 'Android APK').slice(0, 80),
        status: 'Success',
        timestamp: now,
      });
      saveLocalDb(db);

      const cleanUser = sanitizeUser(superAdmin);
      return jsonResp({
        user: cleanUser,
        accessToken: makeLocalToken(cleanUser, 'access'),
        refreshToken: makeLocalToken(cleanUser, 'refresh'),
        staffAccounts: newUsers.map((u) => ({
          username: u.username,
          role: u.role,
          fullName: u.fullName,
          branchName: u.branchName,
        })),
      });
    }
  }

  // 2. Login
  if (pathname === '/api/auth/login' && method === 'POST') {
    const identifier = String(body.identifier || '').trim().toLowerCase();
    const password = String(body.password || '');
    const user = db.users.find(
      (u) =>
        u.username.toLowerCase() === identifier ||
        u.email.toLowerCase() === identifier ||
        u.mobile.replace(/[^0-9]/g, '') === identifier.replace(/[^0-9]/g, '')
    );
    const now = new Date().toISOString();

    if (!user || !user.active) {
      db.loginActivity.unshift({
        id: `log-${Date.now()}`,
        username: identifier || 'unknown',
        role: 'Delivery Person',
        deviceLabel: String(body.deviceLabel || 'Android APK').slice(0, 80),
        status: 'Failed',
        timestamp: now,
      });
      saveLocalDb(db);
      return jsonResp({ error: 'Invalid credentials or inactive account.' }, 401);
    }

    const expectedHash = await hashLocalPassword(password, user.passwordSalt);
    if (expectedHash !== user.passwordHash) {
      db.loginActivity.unshift({
        id: `log-${Date.now()}`,
        username: user.username,
        role: user.role,
        deviceLabel: String(body.deviceLabel || 'Android APK').slice(0, 80),
        status: 'Failed',
        timestamp: now,
      });
      saveLocalDb(db);
      return jsonResp({ error: 'Invalid credentials.' }, 401);
    }

    user.lastLoginAt = now;
    db.loginActivity.unshift({
      id: `log-${Date.now()}`,
      username: user.username,
      role: user.role,
      deviceLabel: String(body.deviceLabel || 'Android APK').slice(0, 80),
      status: 'Success',
      timestamp: now,
    });
    saveLocalDb(db);

    const cleanUser = sanitizeUser(user);
    return jsonResp({
      user: cleanUser,
      accessToken: makeLocalToken(cleanUser, 'access'),
      refreshToken: makeLocalToken(cleanUser, 'refresh'),
      staffAccounts: db.users.map((u) => ({
        username: u.username,
        role: u.role,
        fullName: u.fullName,
        branchName: u.branchName,
      })),
    });
  }

  // 3. Refresh Token
  if (pathname === '/api/auth/refresh' && method === 'POST') {
    const rTok = String(body.refreshToken || '');
    const parts = rTok.split('.');
    if (parts.length !== 3) {
      return jsonResp({ error: 'Invalid refresh token' }, 401);
    }
    try {
      const payload = JSON.parse(atob(parts[1])) as { sub: string; exp: number };
      const user = db.users.find((u) => u.id === payload.sub && u.active);
      if (!user || payload.exp < Date.now()) {
        return jsonResp({ error: 'Refresh token expired' }, 401);
      }
      return jsonResp({ accessToken: makeLocalToken(sanitizeUser(user), 'access') });
    } catch {
      return jsonResp({ error: 'Invalid refresh token' }, 401);
    }
  }

  // 4. Biometric enroll
  if (pathname === '/api/auth/biometric-enroll' && method === 'POST') {
    const auth = parseAuth(init?.headers, db);
    if ('error' in auth) return auth.error;
    auth.user.biometricEnrolled = Boolean(body.enrolled);
    saveLocalDb(db);
    return jsonResp({ biometricEnrolled: auth.user.biometricEnrolled });
  }

  // 4b. Maps Config (static APK environment)
  if (pathname === '/api/maps/config' && method === 'GET') {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';
    return jsonResp({ apiKey, configured: Boolean(apiKey) });
  }

  // 5. Public tracking (GET + POST live GPS share)
  if (pathname === '/api/tracking/public') {
    if (method === 'GET') {
      const q = String(urlObj.searchParams.get('q') || '').trim().toLowerCase();
      if (!q || q.length < 4) {
        return jsonResp({ error: 'Enter a valid Order Number, Tracking Number, or Verified Mobile.' }, 400);
      }
      const normalizedQ = q.replace(/[^a-z0-9]/g, '');
      const match = db.orders.find(
        (o) =>
          o.deliveryOrderId.toLowerCase() === q ||
          o.trackingNumber.toLowerCase() === q ||
          o.customerMobile.replace(/[^0-9]/g, '') === normalizedQ
      );
      if (!match) {
        return jsonResp({ error: 'No matching shipment found.' }, 404);
      }
      const assignedRider = match.riderId
        ? db.riders.find((r) => r.id === match.riderId)
        : undefined;
      const riderLoc = assignedRider?.currentLocation;
      return jsonResp({
        tracking: {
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
        },
      });
    }

    if (method === 'POST') {
      const q = String(body.trackingNumber || body.deliveryOrderId || body.query || '')
        .trim()
        .toLowerCase();
      const match = db.orders.find(
        (o) =>
          o.trackingNumber.toLowerCase() === q ||
          o.deliveryOrderId.toLowerCase() === q
      );
      if (!match) return jsonResp({ error: 'Matching parcel not found.' }, 404);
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
      if (!loc) return jsonResp({ error: 'Valid GPS coordinates (lat, lng) required.' }, 400);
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
        remarks: `Customer shared live GPS (${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)})`,
        location: `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`,
      });
      saveLocalDb(db);
      return jsonResp({
        tracking: {
          deliveryOrderId: match.deliveryOrderId,
          trackingNumber: match.trackingNumber,
          orderStatus: match.status,
          courierName: match.courierName,
          branchName: match.branchName,
          expectedDeliveryDate: match.expectedDeliveryDate,
          areaZone: match.areaZone,
          customerLocation: match.customerLocation || null,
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
        },
      });
    }
  }

  // 6. Orders list & create
  if (pathname === '/api/orders') {
    if (method === 'GET') {
      const auth = parseAuth(init?.headers, db, 'orders');
      if ('error' in auth) return auth.error;
      const branchParam = urlObj.searchParams.get('branchId');
      let orders = db.orders;
      if (auth.user.role === 'Delivery Person') {
        const riderRec = db.riders.find(
          (r) =>
            r.name.toLowerCase() === auth.user.fullName.toLowerCase() ||
            r.mobile === auth.user.username
        );
        orders = orders.filter(
          (o) =>
            (riderRec && o.riderId === riderRec.id) ||
            o.riderName?.toLowerCase() === auth.user.fullName.toLowerCase()
        );
      } else if (branchParam && branchParam !== 'all') {
        orders = orders.filter((o) => o.branchId === branchParam);
      }
      return jsonResp({ orders, branches: db.branches });
    }
    if (method === 'POST') {
      const auth = parseAuth(init?.headers, db, 'create_order');
      if ('error' in auth) return auth.error;
      const customerName = String(body.customerName || '').trim().slice(0, 120);
      const customerMobile = String(body.customerMobile || '').trim().slice(0, 24);
      const deliveryAddress = String(body.deliveryAddress || '').trim().slice(0, 300);
      const productName = String(body.productName || '').trim().slice(0, 180);
      if (!customerName || !customerMobile || !deliveryAddress || !productName) {
        return jsonResp({ error: 'Customer name, mobile, address, and product name are required.' }, 400);
      }
      const now = new Date().toISOString();
      const branch = db.branches.find((b) => b.id === body.branchId) || db.branches[0];
      const courier = db.couriers.find((c) => c.id === body.courierId);
      const rider = db.riders.find((r) => r.id === body.riderId);
      const qty = Math.max(1, Number(body.quantity) || 1);
      const orderAmount = Math.max(0, Number(body.orderAmount) || 0);
      const paidAmount = Math.max(0, Math.min(orderAmount, Number(body.paidAmount) || 0));
      const dueAmount = Math.max(0, orderAmount - paidAmount);
      const codAmount = body.codAmount !== undefined ? Math.max(0, Number(body.codAmount) || 0) : dueAmount;
      const deliveryCharge = Math.max(0, Number(body.deliveryCharge) || 80);
      const actualCourierCost = Math.max(0, Number(body.actualCourierCost) || courier?.deliveryCharge || 60);
      const nextSeq = String(db.orders.length + 1).padStart(3, '0');
      const orderId = `ord-${Date.now()}`;
      const deliveryOrderId = `DLV-2025-${nextSeq}`;
      const trackingNumber = `TRK-${Math.floor(784550 + Math.random() * 9000)}`;

      const newOrder: DeliveryOrder = {
        id: orderId,
        deliveryOrderId,
        salesInvoiceNumber: String(body.salesInvoiceNumber || `INV-TBG-${88400 + db.orders.length + 1}`).slice(0, 50),
        referenceOrderNo: String(body.referenceOrderNo || `TBG-ORD-${66120 + db.orders.length + 1}`).slice(0, 50),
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
        expectedDeliveryDate: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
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
      saveLocalDb(db);
      return jsonResp({ order: newOrder }, 201);
    }
  }

  // 7. Single order /api/orders/:id
  if (pathname.startsWith('/api/orders/')) {
    const id = decodeURIComponent(pathname.slice('/api/orders/'.length));
    const auth = parseAuth(init?.headers, db, 'orders');
    if ('error' in auth) return auth.error;
    const order = db.orders.find((o) => o.id === id || o.deliveryOrderId === id);
    if (!order) return jsonResp({ error: 'Order not found' }, 404);

    if (method === 'GET') {
      return jsonResp({ order });
    }
    if (method === 'PATCH') {
      const action = String(body.action || '');
      const now = new Date().toISOString();

      if (action === 'update_status') {
        if (!hasModuleAccess(auth.user.role, 'update_status')) {
          return jsonResp({ error: 'Forbidden' }, 403);
        }
        const nextStatus = body.newStatus as DeliveryStatus;
        if (!ALL_DELIVERY_STATUSES.includes(nextStatus)) {
          return jsonResp({ error: 'Invalid delivery status' }, 400);
        }
        if (!canTransitionStatus(auth.user.role, nextStatus)) {
          return jsonResp({ error: `Role ${auth.user.role} is not authorized to set status ${nextStatus}` }, 403);
        }
        const prev = order.status;
        order.status = nextStatus;
        order.updatedAt = now;
        if (body.riderId) {
          const r = db.riders.find((item) => item.id === body.riderId);
          if (r) {
            order.riderId = r.id;
            order.riderName = r.name;
          }
        }
        if (body.courierId) {
          const c = db.couriers.find((item) => item.id === body.courierId);
          if (c) {
            order.courierId = c.id;
            order.courierName = c.name;
          }
        }
        order.statusHistory.push({
          id: `sh-${Date.now()}`,
          orderId: order.id,
          previousStatus: prev,
          newStatus: nextStatus,
          timestamp: now,
          updatedBy: auth.user.fullName,
          updatedByRole: auth.user.role,
          remarks: String(body.remarks || `Updated to ${nextStatus}`).slice(0, 250),
          location: order.branchName,
        });
        if (nextStatus === 'Delivery Failed' || nextStatus === 'Return Initiated') {
          if (!db.returns.some((r) => r.orderId === order.id)) {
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
        saveLocalDb(db);
        return jsonResp({ order });
      }

      if (action === 'update_customer_location') {
        const locationPayload = sanitizeCustomerLocation(
          {
            lat: body.lat ?? (body.customerLocation as Record<string, unknown> | undefined)?.lat,
            lng: body.lng ?? (body.customerLocation as Record<string, unknown> | undefined)?.lng,
            accuracyMeters:
              body.accuracyMeters ??
              (body.customerLocation as Record<string, unknown> | undefined)?.accuracyMeters,
            source:
              body.source ??
              (body.customerLocation as Record<string, unknown> | undefined)?.source ??
              'Customer Live GPS',
            liveSharingEnabled:
              body.liveSharingEnabled ??
              (body.customerLocation as Record<string, unknown> | undefined)?.liveSharingEnabled ??
              true,
            shareNote:
              body.shareNote ??
              (body.customerLocation as Record<string, unknown> | undefined)?.shareNote,
          },
          now
        );
        if (!locationPayload) {
          return jsonResp({ error: 'Valid latitude and longitude are required.' }, 400);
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
        saveLocalDb(db);
        return jsonResp({ order });
      }

      if (action === 'create_shipment') {
        const courier = db.couriers.find((c) => c.id === body.courierId) || db.couriers[0];
        const courierId = courier?.id || 'cour-direct';
        const courierName = courier?.name || 'Direct Dispatch';
        const rider = db.riders.find((r) => r.id === body.riderId);
        const trackingNumber = `TRK-${Math.floor(785000 + Math.random() * 9000)}`;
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
                weightKg: 2.5,
                dimensionsCm: '40x30x20',
                quantity: order.quantity,
              },
            ];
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
          expectedDeliveryDate: order.expectedDeliveryDate,
          status: 'Packed',
          isPartial: Boolean(body.isPartial),
          packages,
        });
        order.trackingNumber = trackingNumber;
        order.courierId = courierId;
        order.courierName = courierName;
        if (rider) {
          order.riderId = rider.id;
          order.riderName = rider.name;
        }
        order.updatedAt = now;
        saveLocalDb(db);
        return jsonResp({ order });
      }

      if (action === 'submit_pod') {
        const receiverName = String(body.receiverName || order.customerName || '').trim().slice(0, 120);
        const signatureDataUrl = sanitizeImageDataUrl(body.signatureDataUrl);
        const photoDataUrl = sanitizeImageDataUrl(body.photoDataUrl);
        if (!receiverName || (!photoDataUrl && !signatureDataUrl)) {
          return jsonResp({ error: 'Receiver name and delivery proof image or signature are required.' }, 400);
        }
        const paymentCollected = Math.max(0, Number(body.paymentCollected) || 0);
        const paymentMethod = (body.paymentMethod as PaymentMethod) || 'Cash';
        const gpsString = body.gpsLocation ? String(body.gpsLocation).slice(0, 80) : undefined;
        order.proofOfDelivery = {
          id: `pod-${Date.now()}`,
          orderId: order.id,
          receiverName,
          receiverMobile: String(body.receiverMobile || order.customerMobile).slice(0, 24),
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
        if (order.riderId) {
          const rdr = db.riders.find((item) => item.id === order.riderId);
          if (rdr) {
            if (prevStatus !== 'Delivered') {
              rdr.totalDelivered += 1;
              rdr.codCollectedToday += paymentCollected;
            }
            if (gpsString && gpsString.includes(',')) {
              const [latStr, lngStr] = gpsString.split(',').map((v) => v.trim());
              const lat = Number(latStr);
              const lng = Number(lngStr);
              if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
                rdr.currentLocation = {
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
        saveLocalDb(db);
        return jsonResp({ order });
      }
    }
  }

  // 8. Riders
  if (pathname === '/api/riders') {
    const auth = parseAuth(init?.headers, db, 'tracking');
    if ('error' in auth) return auth.error;
    if (method === 'GET') return jsonResp({ riders: db.riders });
    if (method === 'POST') {
      const name = String(body.name || '').trim().slice(0, 100);
      const mobile = String(body.mobile || '').trim().slice(0, 24);
      if (!name || !mobile) return jsonResp({ error: 'Rider name and mobile are required' }, 400);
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
      saveLocalDb(db);
      return jsonResp({ rider: newRider }, 201);
    }
    if (method === 'PATCH') {
      let rider = db.riders.find((r) => r.id === body.id);
      if (!rider && (body.self || auth.user.role === 'Delivery Person')) {
        const uName = auth.user.fullName.toLowerCase();
        rider = db.riders.find((r) => r.name.toLowerCase() === uName) || db.riders[0];
      }
      if (!rider) return jsonResp({ error: 'Rider not found' }, 404);
      if (body.action === 'update_location' || body.lat !== undefined || body.currentLocation) {
        const now = new Date().toISOString();
        const currentLocObj = (body.currentLocation || {}) as Record<string, unknown>;
        const loc = sanitizeRiderLocation(
          {
            lat: body.lat ?? currentLocObj.lat,
            lng: body.lng ?? currentLocObj.lng,
            accuracyMeters: body.accuracyMeters ?? currentLocObj.accuracyMeters,
            speedKmh: body.speedKmh ?? currentLocObj.speedKmh,
            source: body.source ?? currentLocObj.source ?? 'Rider Live GPS',
            liveTrackingEnabled: body.liveTrackingEnabled ?? currentLocObj.liveTrackingEnabled ?? true,
            note: body.note ?? currentLocObj.note,
          },
          now
        );
        if (!loc) return jsonResp({ error: 'Valid GPS coordinates required.' }, 400);
        rider.currentLocation = loc;
        saveLocalDb(db);
        return jsonResp({ rider });
      }
      if (typeof body.active === 'boolean') rider.active = body.active;
      if (body.assignedArea) rider.assignedArea = String(body.assignedArea).slice(0, 150);
      saveLocalDb(db);
      return jsonResp({ rider });
    }
  }

  // 9. Couriers
  if (pathname === '/api/couriers') {
    const auth = parseAuth(init?.headers, db, 'couriers');
    if ('error' in auth) return auth.error;
    if (method === 'GET') return jsonResp({ couriers: db.couriers.map(sanitizeCourier) });
    if (method === 'POST') {
      const name = String(body.name || '').trim().slice(0, 80);
      if (!name) return jsonResp({ error: 'Courier name required' }, 400);
      const rec: StoredCourierRecord = {
        id: `cour-${Date.now()}`,
        name,
        code: String(body.code || name.toUpperCase().replace(/[^A-Z0-9]/g, '')).slice(0, 24),
        apiBaseUrl: String(body.apiBaseUrl || '').trim(),
        hasApiKey: Boolean(body.apiKey),
        hasApiSecret: Boolean(body.apiSecret),
        apiKeyEncrypted: body.apiKey ? '[MASKED_SERVER_SECRET]' : undefined,
        apiSecretEncrypted: body.apiSecret ? '[MASKED_SERVER_SECRET]' : undefined,
        trackingUrlTemplate: String(body.trackingUrlTemplate || '').slice(0, 250),
        serviceArea: String(body.serviceArea || 'Nationwide').slice(0, 150),
        deliveryCharge: Math.max(0, Number(body.deliveryCharge) || 100),
        codChargePercent: Math.max(0, Number(body.codChargePercent) || 1),
        returnCharge: Math.max(0, Number(body.returnCharge) || 50),
        pickupCharge: Math.max(0, Number(body.pickupCharge) || 0),
        active: true,
        branches: ['Dhaka Branch'],
        integrationMode: body.apiKey && body.apiBaseUrl ? 'API' : 'Manual & Tracking URL',
      };
      db.couriers.push(rec);
      saveLocalDb(db);
      return jsonResp({ courier: sanitizeCourier(rec) }, 201);
    }
    if (method === 'PATCH') {
      const c = db.couriers.find((item) => item.id === body.id);
      if (!c) return jsonResp({ error: 'Courier not found' }, 404);
      if (typeof body.active === 'boolean') c.active = body.active;
      saveLocalDb(db);
      return jsonResp({ courier: sanitizeCourier(c) });
    }
  }

  // 10. Charges
  if (pathname === '/api/charges') {
    const auth = parseAuth(init?.headers, db, 'charges');
    if ('error' in auth) return auth.error;
    if (method === 'GET') {
      return jsonResp({
        chargeRules: db.chargeRules,
        auditLogs: db.auditLogs.filter((a) => a.entityType === 'DeliveryCharge').slice(0, 20),
      });
    }
    if (method === 'POST') {
      const ruleName = String(body.ruleName || '').trim().slice(0, 120);
      if (!ruleName) return jsonResp({ error: 'Rule name required' }, 400);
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
      saveLocalDb(db);
      return jsonResp({ rule }, 201);
    }
  }

  // 11. COD
  if (pathname === '/api/cod') {
    const auth = parseAuth(init?.headers, db, 'cod');
    if ('error' in auth) return auth.error;
    if (method === 'GET') {
      let collections = db.codCollections;
      if (auth.user.role === 'Delivery Person') {
        collections = collections.filter(
          (c) => c.collectedByName.toLowerCase() === auth.user.fullName.toLowerCase()
        );
      }
      return jsonResp({ collections });
    }
    if (method === 'POST') {
      const order = db.orders.find((o) => o.id === body.orderId || o.deliveryOrderId === body.deliveryOrderId);
      if (!order) return jsonResp({ error: 'Order not found' }, 404);
      const collectedAmount = Math.max(0, Number(body.collectedAmount) || 0);
      if (collectedAmount <= 0) return jsonResp({ error: 'Collected amount must be > 0' }, 400);
      const courierCharge = Math.max(0, Number(body.courierCharge) || order.actualCourierCost);
      const expectedSettlement = Math.max(0, collectedAmount - courierCharge);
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
        returnCharge: 0,
        otherCharges: 0,
        expectedSettlement,
        actualSettlement: 0,
        difference: expectedSettlement,
        status: 'Settlement Pending' as const,
        createdAt: new Date().toISOString(),
        remarks: String(body.remarks || 'COD Collection recorded').slice(0, 200),
      };
      db.codCollections.unshift(entry);
      saveLocalDb(db);
      return jsonResp({ collection: entry }, 201);
    }
    if (method === 'PATCH') {
      const entry = db.codCollections.find((c) => c.id === body.id);
      if (!entry) return jsonResp({ error: 'COD record not found' }, 404);
      const actualSettlement = Math.max(0, Number(body.actualSettlement));
      if (!actualSettlement) return jsonResp({ error: 'Invalid settlement amount' }, 400);
      entry.actualSettlement = actualSettlement;
      entry.difference = entry.expectedSettlement - actualSettlement;
      entry.status = 'Settlement Verified';
      entry.verifiedBy = auth.user.fullName;
      entry.verifiedAt = new Date().toISOString();
      saveLocalDb(db);
      return jsonResp({ collection: entry });
    }
  }

  // 12. Returns
  if (pathname === '/api/returns') {
    const auth = parseAuth(init?.headers, db, 'returns');
    if ('error' in auth) return auth.error;
    if (method === 'GET') return jsonResp({ returns: db.returns });
    if (method === 'PATCH') {
      const ret = db.returns.find((r) => r.id === body.id);
      if (!ret) return jsonResp({ error: 'Return record not found' }, 404);
      if (body.action === 'inspect') {
        const result = body.inspectionResult as ReturnOrder['inspectionResult'];
        ret.inspectionResult = result;
        ret.approvedBy = auth.user.fullName;
        ret.status = 'Inspected';
        ret.inventoryRestocked = result === 'Approved for Restock';
        ret.paymentAdjusted = Boolean(body.paymentAdjusted ?? true);
      } else if (body.status) {
        ret.status = body.status as ReturnOrder['status'];
      }
      ret.updatedAt = new Date().toISOString();
      saveLocalDb(db);
      return jsonResp({ returnOrder: ret });
    }
  }

  // 13. Notifications
  if (pathname === '/api/notifications') {
    const auth = parseAuth(init?.headers, db, 'notifications');
    if ('error' in auth) return auth.error;
    if (method === 'GET') return jsonResp({ notifications: db.notifications });
    if (method === 'PATCH') {
      if (body.markAllRead) {
        db.notifications.forEach((n) => {
          n.read = true;
        });
      }
      saveLocalDb(db);
      return jsonResp({ notifications: db.notifications });
    }
  }

  // 14. Reports
  if (pathname === '/api/reports' && method === 'GET') {
    const auth = parseAuth(init?.headers, db, 'reports');
    if ('error' in auth) return auth.error;
    const range = urlObj.searchParams.get('range') || '7d';
    const branchId = urlObj.searchParams.get('branchId') || 'all';
    return jsonResp(computeReportsPayload(db, range, branchId));
  }

  // 15. Settings
  if (pathname === '/api/settings') {
    const auth = parseAuth(init?.headers, db);
    if ('error' in auth) return auth.error;
    if (method === 'GET') {
      return jsonResp({
        settings: {
          ...db.settings,
          companyWhatsappNumber: db.settings.companyWhatsappNumber || '+8801711000000',
        },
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
    if (method === 'PATCH') {
      if (body.action === 'clear_all_data' || body.action === 'reset_sample_data') {
        const clean = createCleanEmptyDb();
        clean.bootstrapped = db.bootstrapped;
        clean.users = db.users;
        clean.branches = db.branches?.length ? db.branches : getDefaultBranches();
        clean.loginActivity = db.loginActivity;
        clean.settings = {
          ...clean.settings,
          ...db.settings,
          sampleDataMode: false,
          lastSyncTime: new Date().toISOString(),
        };
        saveLocalDb(clean);
        try {
          localStorage.setItem(CLEANUP_FLAG_KEY, '1');
        } catch {
          // Ignore
        }
        return jsonResp({ settings: clean.settings, cleared: true });
      }
      if (typeof body.reducedMotion === 'boolean') db.settings.reducedMotion = body.reducedMotion;
      if (body.defaultLanguage === 'en' || body.defaultLanguage === 'bn') db.settings.defaultLanguage = body.defaultLanguage;
      if (typeof body.companyName === 'string' && body.companyName.trim()) db.settings.companyName = body.companyName.trim();
      if (typeof body.tagline === 'string') db.settings.tagline = body.tagline.trim();
      if (typeof body.autoLogoutMinutes === 'number') db.settings.autoLogoutMinutes = Math.min(240, Math.max(5, body.autoLogoutMinutes));
      if (typeof body.notifyWhatsappEnabled === 'boolean') db.settings.notifyWhatsappEnabled = body.notifyWhatsappEnabled;
      if (typeof body.companyWhatsappNumber === 'string') db.settings.companyWhatsappNumber = body.companyWhatsappNumber.trim().slice(0, 30);
      if (typeof body.notifySmsEnabled === 'boolean') db.settings.notifySmsEnabled = body.notifySmsEnabled;
      if (typeof body.notifyEmailEnabled === 'boolean') db.settings.notifyEmailEnabled = body.notifyEmailEnabled;
      saveLocalDb(db);
      return jsonResp({ settings: db.settings });
    }
  }

  // 16. Sync
  if (pathname === '/api/sync' && method === 'POST') {
    const auth = parseAuth(init?.headers, db);
    if ('error' in auth) return auth.error;
    const txId = String(body.transactionId || '').trim();
    const type = String(body.type || '');
    const payload = (body.payload || {}) as Record<string, unknown>;
    if (!txId || !type) return jsonResp({ error: 'transactionId and type required' }, 400);
    if (db.processedSyncTxIds.includes(txId)) {
      return jsonResp({ status: 'duplicate_ignored', transactionId: txId });
    }
    const now = new Date().toISOString();
    if (type === 'STATUS_UPDATE' && payload.newStatus) {
      const order = db.orders.find((o) => o.id === payload.orderId || o.deliveryOrderId === payload.deliveryOrderId);
      if (order) {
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
    }
    db.processedSyncTxIds.push(txId);
    db.settings.lastSyncTime = now;
    saveLocalDb(db);
    return jsonResp({ status: 'synced', transactionId: txId, syncedAt: now });
  }

  return jsonResp({ error: 'Endpoint not found' }, 404);
}

export function installLocalApiBridge(): void {
  if (bridgeInstalled || typeof window === 'undefined') return;
  if (window.location.hostname !== 'appassets.androidplatform.net') return;

  bridgeInstalled = true;
  const nativeFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url;

    const urlObj = new URL(rawUrl, window.location.origin);
    if (urlObj.origin === window.location.origin && urlObj.pathname.startsWith('/api/')) {
      return handleLocalApiRequest(urlObj, init);
    }
    return nativeFetch(input, init);
  };
}
