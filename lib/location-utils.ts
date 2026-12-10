import { CustomerLocation, DeliveryOrder, RiderLocation } from './types';

const ALLOWED_SOURCES: CustomerLocation['source'][] = [
  'Customer Live GPS',
  'Courier/Rider Pin',
  'Map Pin',
  'Address Geocode',
];

const ALLOWED_RIDER_SOURCES: RiderLocation['source'][] = [
  'Rider Live GPS',
  'Dispatch Pin',
  'Address Geocode',
];

function parseValidLatLng(raw: Record<string, unknown>): { lat: number; lng: number } | null {
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    (lat === 0 && lng === 0)
  ) {
    return null;
  }
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

export function sanitizeCustomerLocation(
  raw: unknown,
  fallbackTimestamp = new Date().toISOString()
): CustomerLocation | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const coords = parseValidLatLng(obj);
  if (!coords) return undefined;

  const rawSource = String(obj.source || 'Customer Live GPS') as CustomerLocation['source'];
  const source = ALLOWED_SOURCES.includes(rawSource) ? rawSource : 'Customer Live GPS';
  const accuracyNum = Number(obj.accuracyMeters);

  return {
    lat: coords.lat,
    lng: coords.lng,
    accuracyMeters:
      Number.isFinite(accuracyNum) && accuracyNum >= 0
        ? Math.round(accuracyNum)
        : undefined,
    source,
    sharedAt:
      typeof obj.sharedAt === 'string' && obj.sharedAt.trim()
        ? obj.sharedAt.trim().slice(0, 40)
        : fallbackTimestamp,
    liveSharingEnabled:
      typeof obj.liveSharingEnabled === 'boolean'
        ? obj.liveSharingEnabled
        : source === 'Customer Live GPS',
    shareNote:
      typeof obj.shareNote === 'string' && obj.shareNote.trim()
        ? obj.shareNote.trim().slice(0, 140)
        : undefined,
  };
}

export function sanitizeRiderLocation(
  raw: unknown,
  fallbackTimestamp = new Date().toISOString()
): RiderLocation | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const coords = parseValidLatLng(obj);
  if (!coords) return undefined;

  const rawSource = String(obj.source || 'Rider Live GPS') as RiderLocation['source'];
  const source = ALLOWED_RIDER_SOURCES.includes(rawSource) ? rawSource : 'Rider Live GPS';
  const accuracyNum = Number(obj.accuracyMeters);
  const speedNum = Number(obj.speedKmh);

  return {
    lat: coords.lat,
    lng: coords.lng,
    accuracyMeters:
      Number.isFinite(accuracyNum) && accuracyNum >= 0
        ? Math.round(accuracyNum)
        : undefined,
    speedKmh:
      Number.isFinite(speedNum) && speedNum >= 0
        ? Number(speedNum.toFixed(1))
        : undefined,
    source,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 40)
        : fallbackTimestamp,
    liveTrackingEnabled:
      typeof obj.liveTrackingEnabled === 'boolean'
        ? obj.liveTrackingEnabled
        : source === 'Rider Live GPS',
    note:
      typeof obj.note === 'string' && obj.note.trim()
        ? obj.note.trim().slice(0, 140)
        : undefined,
  };
}

export function buildGoogleMapsNavigateUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

export function normalizeWhatsappDigits(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('01') && digits.length === 11) {
    return `88${digits}`;
  }
  return digits;
}

export function buildWhatsappMessageUrl(phone: string, message: string): string {
  const digits = normalizeWhatsappDigits(phone);
  const encoded = encodeURIComponent(message);
  return digits
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildDeliveryDoneWhatsappText(params: {
  companyName: string;
  order: DeliveryOrder;
  receiverName: string;
  deliveredQty: number;
  paymentCollected: number;
  paymentMethod: string;
  completedBy: string;
  completedAtLabel: string;
  gpsCoordinates?: string;
  remarks?: string;
  hasProofImage: boolean;
}): string {
  const {
    companyName,
    order,
    receiverName,
    deliveredQty,
    paymentCollected,
    paymentMethod,
    completedBy,
    completedAtLabel,
    gpsCoordinates,
    remarks,
    hasProofImage,
  } = params;

  const lines = [
    `*Delivery Management — ${companyName}*`,
    `✅ *DELIVERY COMPLETED (DONE)*`,
    ``,
    `📦 *Order ID:* ${order.deliveryOrderId}`,
    `🔎 *Tracking:* ${order.trackingNumber}`,
    `🧾 *Invoice:* ${order.salesInvoiceNumber}`,
    `👤 *Customer:* ${order.customerName} (${order.customerMobile})`,
    `📍 *Address:* ${order.deliveryAddress} (${order.areaZone})`,
    `👕 *Product:* ${order.productName} | Qty: ${deliveredQty} ${order.unit}`,
    `💰 *Order Amount:* ৳${order.orderAmount.toLocaleString('en-IN')}`,
    `💵 *COD Collected:* ৳${paymentCollected.toLocaleString('en-IN')} (${paymentMethod})`,
    `✍️ *Receiver:* ${receiverName}`,
    `🛵 *Rider/Staff:* ${order.riderName || completedBy}`,
    `📸 *Delivery Proof Photo:* ${hasProofImage ? 'Attached & Saved in App' : 'Verified'}`,
    `🕒 *Completed At:* ${completedAtLabel}`,
  ];

  if (gpsCoordinates && gpsCoordinates.includes(',')) {
    const parts = gpsCoordinates.split(',').map((s) => Number(s.trim()));
    if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      lines.push(`📌 *Delivery GPS Pin:* ${buildGoogleMapsPinUrl(parts[0], parts[1])}`);
    } else {
      lines.push(`📌 *GPS:* ${gpsCoordinates}`);
    }
  } else if (order.customerLocation) {
    lines.push(
      `📌 *Customer Location Pin:* ${buildGoogleMapsPinUrl(
        order.customerLocation.lat,
        order.customerLocation.lng
      )}`
    );
  }

  if (remarks?.trim()) {
    lines.push(`📝 *Note:* ${remarks.trim()}`);
  }

  return lines.join('\n');
}
