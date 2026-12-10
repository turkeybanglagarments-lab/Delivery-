'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bike,
  Camera,
  CheckCircle2,
  Crosshair,
  MapPin,
  MessageCircle,
  Navigation,
  PackagePlus,
  Phone,
  Printer,
  Radio,
  Truck,
  X,
} from 'lucide-react';
import {
  CourierCompany,
  CustomerLocation,
  DeliveryOrder,
  DeliveryStatus,
  FailedReason,
  Rider,
  UserAccount,
} from '@/lib/types';
import {
  CustomerLiveLocationMap,
  ordersToPinItems,
  ridersToPinItems,
} from './CustomerLiveLocationMap';
import { ALL_DELIVERY_STATUSES, canTransitionStatus, hasModuleAccess } from '@/lib/permissions';
import { formatBDT, formatDateTimeBD } from '@/lib/i18n';
import { enqueueOfflineTransaction } from '@/lib/offline-sync';
import { buildGoogleMapsNavigateUrl, buildGoogleMapsPinUrl } from '@/lib/location-utils';
import { geocodeAddressViaProxy, requestBrowserGps } from '@/lib/maps-client';

const FAILED_REASONS: FailedReason[] = [
  'Customer Not Available',
  'Phone Not Reachable',
  'Wrong Address',
  'Customer Refused',
  'Payment Issue',
  'Product Damaged',
  'Courier Delay',
  'Other',
];

interface OrderDetailModalProps {
  order: DeliveryOrder;
  user: UserAccount;
  accessToken: string;
  mapsApiKey: string;
  couriers: CourierCompany[];
  riders: Rider[];
  isOnline: boolean;
  onClose: () => void;
  onOrderUpdated: (updated: DeliveryOrder) => void;
  onOpenProof: (order: DeliveryOrder) => void;
  onCompleteOrder?: (order: DeliveryOrder) => void;
  onRefreshAll: () => void;
}

export function OrderDetailModal({
  order,
  user,
  accessToken,
  mapsApiKey,
  couriers,
  riders,
  isOnline,
  onClose,
  onOrderUpdated,
  onOpenProof,
  onCompleteOrder,
  onRefreshAll,
}: OrderDetailModalProps) {
  const assignedRider = riders.find((r) => r.id === order.riderId);
  const [nextStatus, setNextStatus] = useState<DeliveryStatus>(order.status);
  const [statusRemarks, setStatusRemarks] = useState('');
  const [failedReason, setFailedReason] = useState<FailedReason>('Customer Not Available');
  const [selectedRiderId, setSelectedRiderId] = useState(order.riderId || '');
  const [selectedCourierId, setSelectedCourierId] = useState(order.courierId || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  // New Shipment Form
  const [showShipmentForm, setShowShipmentForm] = useState(false);
  const [shpWeight, setShpWeight] = useState('4.5');
  const [shpDims, setShpDims] = useState('40x30x25');
  const [shpQty, setShpQty] = useState(String(order.quantity));
  const [shpPartial, setShpPartial] = useState(false);

  // Customer Live Location state
  const [showLiveMap, setShowLiveMap] = useState(Boolean(order.customerLocation));
  const [liveWatching, setLiveWatching] = useState(false);
  const [locUpdating, setLocUpdating] = useState(false);
  const watchIdRef = useRef<number | null>(null);

  const canEditStatus = hasModuleAccess(user.role, 'update_status');
  const canCreateShipment = hasModuleAccess(user.role, 'shipments');

  const persistCustomerLocation = useCallback(
    async (payload: {
      lat: number;
      lng: number;
      accuracyMeters?: number;
      source: CustomerLocation['source'];
      liveSharingEnabled?: boolean;
    }) => {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: 'update_customer_location',
          ...payload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update customer live location.');
      }
      onOrderUpdated(data.order);
      setShowLiveMap(true);
    },
    [order.id, accessToken, onOrderUpdated]
  );

  useEffect(() => {
    if (!liveWatching) {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    let lastSentAt = 0;
    const id = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now();
        if (now - lastSentAt < 6000) return;
        lastSentAt = now;
        try {
          await persistCustomerLocation({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracyMeters: Math.round(pos.coords.accuracy || 0),
            source: user.role === 'Delivery Person' ? 'Courier/Rider Pin' : 'Customer Live GPS',
            liveSharingEnabled: true,
          });
          setFeedback('Live GPS tracking active & synced to parcel.');
        } catch (err) {
          setFeedback(err instanceof Error ? err.message : 'Unable to sync live GPS.');
        }
      },
      () => {
        setFeedback('Unable to stream live GPS. Check device location permission.');
        setLiveWatching(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
    watchIdRef.current = id;

    return () => {
      navigator.geolocation.clearWatch(id);
      watchIdRef.current = null;
    };
  }, [liveWatching, persistCustomerLocation, user.role]);

  const handleStatusUpdate = async () => {
    setFeedback('');
    setSaving(true);
    try {
      if (!isOnline) {
        await enqueueOfflineTransaction('STATUS_UPDATE', {
          orderId: order.id,
          deliveryOrderId: order.deliveryOrderId,
          newStatus: nextStatus,
          remarks: statusRemarks || `Offline status change to ${nextStatus}`,
        });
        setFeedback('Offline mode: Status change saved to local encrypted sync queue.');
        setSaving(false);
        return;
      }

      const res = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: 'update_status',
          newStatus: nextStatus,
          remarks: statusRemarks,
          failedReason,
          riderId: selectedRiderId || undefined,
          courierId: selectedCourierId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || 'Failed to update status');
      } else {
        onOrderUpdated(data.order);
        onRefreshAll();
        setFeedback('Delivery status updated and logged.');
        setStatusRemarks('');
      }
    } catch {
      setFeedback('Network error updating status.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: 'create_shipment',
          courierId: selectedCourierId || couriers[0]?.id,
          riderId: selectedRiderId || undefined,
          isPartial: shpPartial,
          packages: [
            {
              packageNumber: `PKG-${order.shipments.length + 1}`,
              weightKg: Number(shpWeight) || 2,
              dimensionsCm: shpDims,
              quantity: Number(shpQty) || order.quantity,
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || 'Unable to create shipment');
      } else {
        onOrderUpdated(data.order);
        setShowShipmentForm(false);
        setFeedback('Shipment & package consignment created.');
      }
    } catch {
      setFeedback('Failed to create shipment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto holo-card-elevated rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-cyan-500/20">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-bold text-white font-mono">
                {order.deliveryOrderId}
              </h2>
              <span className="px-2.5 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-xs font-semibold text-cyan-200">
                {order.status}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400 font-mono">
              Invoice: {order.salesInvoiceNumber} · Ref: {order.referenceOrderNo} · Tracking:{' '}
              {order.trackingNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800/80 flex items-center justify-center text-slate-300 hover:text-white"
            aria-label="Close detail"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Customer & Product Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-[#040E28]/80 border border-cyan-500/20 p-4 space-y-2">
            <p className="text-xs font-semibold text-cyan-300">Customer & Destination</p>
            <p className="text-sm font-bold text-white">
              {order.customerName}{' '}
              <span className="text-xs font-mono text-slate-400">({order.customerCode})</span>
            </p>
            <p className="text-xs text-slate-300">{order.deliveryAddress}</p>
            <p className="text-xs text-slate-400">
              Zone: {order.areaZone} · {order.branchName}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href={`tel:${order.customerMobile}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/25 border border-blue-400/30 text-xs text-blue-200 hover:text-white"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>{order.customerMobile}</span>
              </a>
              {order.whatsappNumber && (
                <a
                  href={`https://wa.me/${order.whatsappNumber.replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/25 border border-emerald-400/30 text-xs text-emerald-200 hover:text-white"
                >
                  <span>WhatsApp</span>
                </a>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-[#040E28]/80 border border-cyan-500/20 p-4 space-y-2">
            <p className="text-xs font-semibold text-cyan-300">Garments & Financials</p>
            <p className="text-sm font-bold text-white">{order.productName}</p>
            <p className="text-xs font-mono text-slate-300">
              SKU: {order.productCode} · Qty: {order.quantity} {order.unit}
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div>
                <span className="text-slate-400">Order Amount:</span>{' '}
                <span className="font-mono font-bold text-white tabular-nums">
                  {formatBDT(order.orderAmount)}
                </span>
              </div>
              <div>
                <span className="text-slate-400">COD Due:</span>{' '}
                <span className="font-mono font-bold text-rose-300 tabular-nums">
                  {formatBDT(order.codAmount)}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Paid:</span>{' '}
                <span className="font-mono text-emerald-300 tabular-nums">
                  {formatBDT(order.paidAmount)}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Delivery Charge:</span>{' '}
                <span className="font-mono text-cyan-300 tabular-nums">
                  {formatBDT(order.deliveryCharge)}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              Method: {order.deliveryMethod} · Courier: {order.courierName}
              {order.riderName ? ` · Rider: ${order.riderName}` : ''}
            </p>
            {assignedRider?.currentLocation && (
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] border-t border-cyan-500/15">
                <span className="text-amber-300 font-mono flex items-center gap-1">
                  <Bike className="h-3.5 w-3.5" />
                  <span>
                    Rider Live: {assignedRider.currentLocation.lat.toFixed(4)},{' '}
                    {assignedRider.currentLocation.lng.toFixed(4)}
                  </span>
                </span>
                <a
                  href={buildGoogleMapsPinUrl(
                    assignedRider.currentLocation.lat,
                    assignedRider.currentLocation.lng
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="text-cyan-300 hover:text-white underline"
                >
                  Track Rider
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Customer Live Location Panel */}
        <div className="rounded-2xl bg-[#040E28]/90 border border-cyan-500/25 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-emerald-400" />
                <span>Customer Live Location</span>
              </p>
              {order.customerLocation ? (
                <p className="mt-0.5 text-[11px] font-mono text-emerald-300">
                  {order.customerLocation.lat.toFixed(5)}, {order.customerLocation.lng.toFixed(5)}
                  {order.customerLocation.accuracyMeters
                    ? ` (±${order.customerLocation.accuracyMeters}m)`
                    : ''}{' '}
                  · {order.customerLocation.source} · {formatDateTimeBD(order.customerLocation.sharedAt)}
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] text-amber-300">
                  Not pinned yet — capture live GPS, locate address, or tap on map below.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={locUpdating}
                onClick={async () => {
                  setFeedback('');
                  setLocUpdating(true);
                  try {
                    const gps = await requestBrowserGps();
                    await persistCustomerLocation({
                      ...gps,
                      source: user.role === 'Delivery Person' ? 'Courier/Rider Pin' : 'Customer Live GPS',
                      liveSharingEnabled: true,
                    });
                    setFeedback('Customer live GPS location updated on this parcel.');
                  } catch (err) {
                    setFeedback(err instanceof Error ? err.message : 'Unable to capture live GPS.');
                  } finally {
                    setLocUpdating(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-xs font-semibold text-cyan-200 hover:text-white"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>{locUpdating ? 'Pinning...' : 'Capture Live GPS'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!liveWatching && (typeof navigator === 'undefined' || !navigator.geolocation)) {
                    setFeedback('GPS geolocation is not supported on this device.');
                    return;
                  }
                  setLiveWatching((v) => !v);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                  liveWatching
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                    : 'bg-slate-800/80 border-cyan-500/30 text-slate-200 hover:text-white'
                }`}
              >
                <Radio className={`h-3.5 w-3.5 ${liveWatching ? 'animate-pulse text-emerald-400' : ''}`} />
                <span>{liveWatching ? 'Live GPS On' : 'Live Watch'}</span>
              </button>

              {mapsApiKey && (
                <button
                  type="button"
                  disabled={locUpdating}
                  onClick={async () => {
                    setFeedback('');
                    setLocUpdating(true);
                    try {
                      const geo = await geocodeAddressViaProxy(
                        `${order.deliveryAddress}, ${order.areaZone}, Bangladesh`,
                        accessToken
                      );
                      await persistCustomerLocation({
                        lat: geo.lat,
                        lng: geo.lng,
                        source: 'Address Geocode',
                        liveSharingEnabled: false,
                      });
                      setFeedback(`Address located via Google Maps: ${geo.formattedAddress}`);
                    } catch (err) {
                      setFeedback(err instanceof Error ? err.message : 'Unable to locate address.');
                    } finally {
                      setLocUpdating(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/25 border border-blue-400/40 text-xs font-semibold text-blue-200 hover:text-white"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Locate Address</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowLiveMap((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg holo-panel text-xs font-semibold text-slate-200 hover:text-white"
              >
                <span>{showLiveMap ? 'Hide Map' : 'Open Map'}</span>
              </button>

              {order.customerLocation && (
                <a
                  href={buildGoogleMapsNavigateUrl(
                    order.customerLocation.lat,
                    order.customerLocation.lng
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>Navigate</span>
                </a>
              )}
            </div>
          </div>

          {showLiveMap && (
            <CustomerLiveLocationMap
              apiKey={mapsApiKey}
              allowMapClickPin
              heightClass="h-[240px] sm:h-[280px]"
              parcels={ordersToPinItems([order])}
              riders={assignedRider ? ridersToPinItems([assignedRider]) : []}
              selectedParcelId={order.id}
              selectedRiderId={assignedRider?.id}
              routeOrigin={
                assignedRider?.currentLocation && order.customerLocation
                  ? {
                      lat: assignedRider.currentLocation.lat,
                      lng: assignedRider.currentLocation.lng,
                    }
                  : null
              }
              routeDestination={
                assignedRider?.currentLocation && order.customerLocation
                  ? {
                      lat: order.customerLocation.lat,
                      lng: order.customerLocation.lng,
                    }
                  : null
              }
              onMapClickCoordinates={async (coords) => {
                setFeedback('');
                setLocUpdating(true);
                try {
                  await persistCustomerLocation({
                    lat: coords.lat,
                    lng: coords.lng,
                    source: 'Map Pin',
                    liveSharingEnabled: false,
                  });
                  setFeedback('Updated customer pin from Google Map tap.');
                } catch (err) {
                  setFeedback(err instanceof Error ? err.message : 'Unable to save map pin.');
                } finally {
                  setLocUpdating(false);
                }
              }}
            />
          )}
        </div>

        {/* Status Workflow Updater */}
        {canEditStatus && (
          <div className="rounded-2xl bg-[#051232]/90 border border-cyan-500/25 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-cyan-300">
                Delivery Workflow Transition
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {hasModuleAccess(user.role, 'proof') && onCompleteOrder && order.status !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => onCompleteOrder(order)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-500 text-xs font-bold text-white hover:brightness-110"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>
                      {order.status === 'Delivered' ? 'Done ✓ · WhatsApp' : 'Done & Send WhatsApp'}
                    </span>
                  </button>
                )}
                {hasModuleAccess(user.role, 'proof') && (
                  <button
                    type="button"
                    onClick={() => onOpenProof(order)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/30 border border-emerald-400/40 text-xs font-semibold text-emerald-200 hover:text-white"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Capture POD</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as DeliveryStatus)}
                className="min-h-[42px] px-3 rounded-xl bg-[#030A1C] border border-cyan-500/30 text-xs text-white"
              >
                {ALL_DELIVERY_STATUSES.map((st) => (
                  <option
                    key={st}
                    value={st}
                    disabled={!canTransitionStatus(user.role, st)}
                  >
                    {st}
                  </option>
                ))}
              </select>

              {user.role !== 'Delivery Person' && (
                <select
                  value={selectedRiderId}
                  onChange={(e) => setSelectedRiderId(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#030A1C] border border-cyan-500/30 text-xs text-white"
                >
                  <option value="">Assign Rider (Optional)</option>
                  {riders.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.branchName})
                    </option>
                  ))}
                </select>
              )}

              {user.role !== 'Delivery Person' && (
                <select
                  value={selectedCourierId}
                  onChange={(e) => setSelectedCourierId(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#030A1C] border border-cyan-500/30 text-xs text-white"
                >
                  <option value="">Select Courier</option>
                  {couriers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {(nextStatus === 'Delivery Failed' || nextStatus === 'Return Initiated') && (
              <div>
                <label className="block text-[11px] text-amber-300 mb-1">
                  Failed / Return Reason
                </label>
                <select
                  value={failedReason}
                  onChange={(e) => setFailedReason(e.target.value as FailedReason)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#030A1C] border border-amber-500/40 text-xs text-white"
                >
                  {FAILED_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={statusRemarks}
                onChange={(e) => setStatusRemarks(e.target.value)}
                placeholder="Remarks / Location note..."
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#030A1C] border border-cyan-500/30 text-xs text-white"
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleStatusUpdate}
                className="min-h-[42px] px-5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-semibold text-white whitespace-nowrap"
              >
                {saving ? 'Saving...' : 'Update Status'}
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <div className="rounded-xl bg-cyan-950/60 border border-cyan-400/40 px-3.5 py-2.5 text-xs text-cyan-200">
            {feedback}
          </div>
        )}

        {/* Shipments & Packages */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Truck className="h-4 w-4 text-cyan-400" />
              <span>Shipments & Consignments ({order.shipments.length})</span>
            </h3>
            <div className="flex items-center gap-2">
              {canCreateShipment && (
                <button
                  type="button"
                  onClick={() => setShowShipmentForm(!showShipmentForm)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg holo-panel text-xs font-medium text-cyan-300 hover:text-white"
                >
                  <PackagePlus className="h-3.5 w-3.5" />
                  <span>Add Shipment</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg holo-panel text-xs font-medium text-slate-200 hover:text-white no-print"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Label</span>
              </button>
            </div>
          </div>

          {showShipmentForm && (
            <form
              onSubmit={handleAddShipment}
              className="rounded-xl bg-[#040E28] border border-cyan-500/30 p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5"
            >
              <input
                type="number"
                step="0.1"
                value={shpWeight}
                onChange={(e) => setShpWeight(e.target.value)}
                placeholder="Weight (kg)"
                className="min-h-[38px] px-2.5 rounded-lg bg-[#030A1C] border border-cyan-500/30 text-xs text-white"
              />
              <input
                type="text"
                value={shpDims}
                onChange={(e) => setShpDims(e.target.value)}
                placeholder="Dims (cm)"
                className="min-h-[38px] px-2.5 rounded-lg bg-[#030A1C] border border-cyan-500/30 text-xs text-white"
              />
              <input
                type="number"
                value={shpQty}
                onChange={(e) => setShpQty(e.target.value)}
                placeholder="Qty"
                className="min-h-[38px] px-2.5 rounded-lg bg-[#030A1C] border border-cyan-500/30 text-xs text-white"
              />
              <button
                type="submit"
                disabled={saving}
                className="min-h-[38px] rounded-lg bg-blue-600 text-xs font-semibold text-white"
              >
                Save Shipment
              </button>
              <label className="col-span-2 flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={shpPartial}
                  onChange={(e) => setShpPartial(e.target.checked)}
                />
                <span>Mark as Partial Shipment</span>
              </label>
            </form>
          )}

          {order.shipments.map((s) => (
            <div
              key={s.id}
              className="rounded-xl bg-[#040E28]/80 border border-cyan-500/20 p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div>
                <p className="font-mono font-bold text-white">
                  {s.shipmentNumber} · {s.trackingNumber}
                </p>
                <p className="text-slate-400">
                  {s.courierName} · {s.packages.length} package(s) (
                  {s.packages.map((p) => `${p.weightKg}kg / ${p.dimensionsCm}cm`).join(', ')})
                </p>
              </div>
              <div className="text-right">
                <span className="text-cyan-300 font-semibold">{s.status}</span>
                {s.isPartial && (
                  <p className="text-[11px] text-amber-300">Partial Shipment</p>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Status Audit Timeline */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-white">Status History</h3>
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {order.statusHistory.map((h) => (
              <div
                key={h.id}
                className="rounded-xl bg-[#040E28]/70 border border-cyan-500/15 p-2.5 flex items-start justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-white">
                      {h.previousStatus ? `${h.previousStatus} → ` : ''}
                      {h.newStatus}
                    </p>
                    <p className="text-slate-300">{h.remarks}</p>
                    <p className="text-[11px] text-slate-400 inline-flex items-center gap-1 mt-0.5">
                      <MapPin className="h-3 w-3 text-cyan-400" />
                      <span>
                        {h.location || order.branchName} · By {h.updatedBy} ({h.updatedByRole})
                      </span>
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-cyan-300 whitespace-nowrap tabular-nums">
                  {formatDateTimeBD(h.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
