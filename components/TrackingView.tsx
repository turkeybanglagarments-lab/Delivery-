'use client';

import React, { useMemo, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  Globe,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { DeliveryOrder, Language, Rider, UserAccount } from '@/lib/types';
import { formatDateTimeBD, t } from '@/lib/i18n';
import {
  CustomerLiveLocationMap,
  ordersToPinItems,
  ridersToPinItems,
} from './CustomerLiveLocationMap';
import { buildGoogleMapsNavigateUrl, buildGoogleMapsPinUrl } from '@/lib/location-utils';
import { geocodeAddressViaProxy, requestBrowserGps } from '@/lib/maps-client';

interface TrackingViewProps {
  lang: Language;
  user: UserAccount;
  accessToken: string;
  mapsApiKey: string;
  orders: DeliveryOrder[];
  riders: Rider[];
  reducedMotion: boolean;
  onOpenCustomerPortal: () => void;
  onOrderUpdated: (updated: DeliveryOrder) => void;
  onRiderUpdated?: (updated: Rider) => void;
}

export function TrackingView({
  lang,
  user,
  accessToken,
  mapsApiKey,
  orders,
  riders,
  onOpenCustomerPortal,
  onOrderUpdated,
  onRiderUpdated,
}: TrackingViewProps) {
  const [query, setQuery] = useState(orders[0]?.trackingNumber || '');
  const [mapScope, setMapScope] = useState<'all' | 'riders' | 'selected'>('all');
  const [driverGps, setDriverGps] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [trackNotice, setTrackNotice] = useState('');

  const selectedOrder = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (
      orders.find(
        (o) =>
          o.trackingNumber.toLowerCase() === q ||
          o.deliveryOrderId.toLowerCase() === q ||
          o.id === q
      ) || orders[0]
    );
  }, [orders, query]);

  const assignedRider = useMemo(
    () => (selectedOrder?.riderId ? riders.find((r) => r.id === selectedOrder.riderId) : undefined),
    [riders, selectedOrder]
  );

  const liveRiderCount = useMemo(
    () => riders.filter((r) => Boolean(r.currentLocation)).length,
    [riders]
  );

  const latestEvent =
    selectedOrder?.statusHistory[selectedOrder.statusHistory.length - 1];

  const progressPct = useMemo(() => {
    if (!selectedOrder) return 20;
    const s = selectedOrder.status;
    if (s === 'Delivered') return 95;
    if (s === 'Out for Delivery') return 78;
    if (s === 'In Transit') return 55;
    if (s === 'Picked Up') return 38;
    if (s === 'Assigned' || s === 'Packed') return 22;
    return 12;
  }, [selectedOrder]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            {t(lang, 'shipmentTracking')}
          </h1>
          <p className="text-xs text-slate-400">
            Verified tracking milestones · Asia/Dhaka timestamps
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCustomerPortal}
          className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl holo-panel text-xs font-semibold text-cyan-300 hover:text-white"
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Customer Portal Preview</span>
        </button>
      </div>

      {/* Tracking Search */}
      <div className="holo-panel rounded-2xl p-3.5 space-y-2.5">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-cyan-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Tracking Number or Order ID..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400 font-mono"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {orders.slice(0, 6).map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setQuery(o.trackingNumber)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono whitespace-nowrap shrink-0 transition-colors ${
                selectedOrder?.id === o.id
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white'
                  : 'bg-[#040E28]/80 text-cyan-300 hover:text-white border border-cyan-500/20'
              }`}
            >
              {o.trackingNumber}
            </button>
          ))}
        </div>
      </div>

      {selectedOrder ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Futuristic Route Map Visualization */}
          <div className="lg:col-span-7 holo-card-elevated rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-2xl font-extrabold text-white tabular-nums">
                  {selectedOrder.trackingNumber}
                </p>
                <p className="text-xs text-slate-300">
                  {selectedOrder.deliveryOrderId} · {selectedOrder.courierName}
                </p>
              </div>
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-sm font-semibold">
                <Truck className="h-4 w-4" />
                <span>{selectedOrder.status}</span>
              </div>
            </div>

            {/* Live Customer Location & Google Maps Tracking */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-[#040E28] border border-cyan-500/30 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setMapScope('all')}
                    className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 ${
                      mapScope === 'all'
                        ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>Parcels & Riders</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapScope('riders')}
                    className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 ${
                      mapScope === 'riders'
                        ? 'bg-gradient-to-r from-amber-600 to-orange-500 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Bike className="h-3.5 w-3.5" />
                    <span>Riders Live ({liveRiderCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapScope('selected')}
                    className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 ${
                      mapScope === 'selected'
                        ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>Selected Parcel</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    disabled={locating}
                    onClick={async () => {
                      setTrackNotice('');
                      setLocating(true);
                      try {
                        const gps = await requestBrowserGps();
                        const res = await fetch('/api/riders', {
                          method: 'PATCH',
                          headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${accessToken}`,
                          },
                          body: JSON.stringify({
                            id: selectedOrder.riderId || undefined,
                            self: !selectedOrder.riderId || user.role === 'Delivery Person',
                            action: 'update_location',
                            ...gps,
                            source: 'Rider Live GPS',
                            liveTrackingEnabled: true,
                          }),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(data.error || 'Unable to update rider live GPS');
                        if (data.rider) onRiderUpdated?.(data.rider);
                        setDriverGps({ lat: gps.lat, lng: gps.lng });
                        setTrackNotice(`Rider live GPS updated (${data.rider?.name || user.fullName}).`);
                      } catch (err) {
                        setTrackNotice(err instanceof Error ? err.message : 'Rider GPS update failed.');
                      } finally {
                        setLocating(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:text-white font-semibold inline-flex items-center gap-1.5"
                  >
                    <Bike className="h-3.5 w-3.5" />
                    <span>{locating ? 'Saving...' : 'Update Rider GPS'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={locating}
                    onClick={async () => {
                      setTrackNotice('');
                      setLocating(true);
                      try {
                        const gps = await requestBrowserGps();
                        const res = await fetch(`/api/orders/${selectedOrder.id}`, {
                          method: 'PATCH',
                          headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${accessToken}`,
                          },
                          body: JSON.stringify({
                            action: 'update_customer_location',
                            ...gps,
                            source: 'Customer Live GPS',
                            liveSharingEnabled: true,
                          }),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(data.error || 'Failed to save GPS pin');
                        onOrderUpdated(data.order);
                        setTrackNotice(`Pinned customer GPS on ${selectedOrder.deliveryOrderId}.`);
                      } catch (err) {
                        setTrackNotice(err instanceof Error ? err.message : 'GPS capture failed.');
                      } finally {
                        setLocating(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:text-white font-semibold inline-flex items-center gap-1.5"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>Pin Parcel GPS</span>
                  </button>

                  {mapsApiKey && !selectedOrder.customerLocation && (
                    <button
                      type="button"
                      disabled={locating}
                      onClick={async () => {
                        setTrackNotice('');
                        setLocating(true);
                        try {
                          const geo = await geocodeAddressViaProxy(
                            `${selectedOrder.deliveryAddress}, ${selectedOrder.areaZone}, Bangladesh`,
                            accessToken
                          );
                          const res = await fetch(`/api/orders/${selectedOrder.id}`, {
                            method: 'PATCH',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${accessToken}`,
                            },
                            body: JSON.stringify({
                              action: 'update_customer_location',
                              lat: geo.lat,
                              lng: geo.lng,
                              source: 'Address Geocode',
                              liveSharingEnabled: false,
                            }),
                          });
                          const data = await res.json().catch(() => ({}));
                          if (!res.ok) throw new Error(data.error || 'Unable to save pin');
                          onOrderUpdated(data.order);
                          setTrackNotice(`Located ${selectedOrder.deliveryOrderId} via Google Maps.`);
                        } catch (err) {
                          setTrackNotice(err instanceof Error ? err.message : 'Locate failed.');
                        } finally {
                          setLocating(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600/25 border border-blue-400/40 text-blue-200 hover:text-white font-semibold inline-flex items-center gap-1.5"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      <span>Locate Address</span>
                    </button>
                  )}

                  {mapsApiKey && selectedOrder.customerLocation && (
                    <button
                      type="button"
                      onClick={async () => {
                        setTrackNotice('');
                        try {
                          const gps = await requestBrowserGps();
                          setDriverGps({ lat: gps.lat, lng: gps.lng });
                          setMapScope('selected');
                          setTrackNotice('Showing live route from your current GPS to customer.');
                        } catch (err) {
                          setTrackNotice(
                            err instanceof Error ? err.message : 'Could not read current GPS for route.'
                          );
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 hover:text-white font-semibold inline-flex items-center gap-1.5"
                    >
                      <RouteIcon className="h-3.5 w-3.5" />
                      <span>Route to Customer</span>
                    </button>
                  )}
                </div>
              </div>

              {trackNotice && (
                <div className="rounded-xl bg-cyan-950/60 border border-cyan-400/35 px-3 py-2 text-xs text-cyan-200">
                  {trackNotice}
                </div>
              )}

              <CustomerLiveLocationMap
                apiKey={mapsApiKey}
                parcels={
                  mapScope === 'riders'
                    ? []
                    : ordersToPinItems(mapScope === 'all' ? orders : [selectedOrder])
                }
                riders={
                  mapScope === 'selected'
                    ? assignedRider
                      ? ridersToPinItems([assignedRider])
                      : []
                    : ridersToPinItems(riders)
                }
                selectedParcelId={selectedOrder.id}
                selectedRiderId={assignedRider?.id}
                routeOrigin={
                  driverGps ||
                  (mapScope === 'selected' && assignedRider?.currentLocation
                    ? {
                        lat: assignedRider.currentLocation.lat,
                        lng: assignedRider.currentLocation.lng,
                      }
                    : null)
                }
                routeDestination={
                  mapScope === 'selected' && selectedOrder.customerLocation
                    ? {
                        lat: selectedOrder.customerLocation.lat,
                        lng: selectedOrder.customerLocation.lng,
                      }
                    : null
                }
                heightClass="h-[280px] sm:h-[330px]"
                onSelectParcel={(id) => {
                  const found = orders.find((o) => o.id === id);
                  if (found) setQuery(found.trackingNumber);
                }}
              />

              {/* Assigned Rider Live Location Card */}
              <div className="rounded-xl bg-[#030A1C]/90 border border-amber-500/25 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Bike className="h-4 w-4 text-amber-400 shrink-0" />
                  <div>
                    <p className="font-semibold text-white">
                      {assignedRider
                        ? `Assigned Rider: ${assignedRider.name} (${assignedRider.vehicleType})`
                        : 'Rider Live Fleet Status'}
                    </p>
                    <p className="text-[11px] text-amber-200 font-mono">
                      {assignedRider?.currentLocation
                        ? `${assignedRider.currentLocation.lat.toFixed(
                            5
                          )}, ${assignedRider.currentLocation.lng.toFixed(5)} · ${
                            assignedRider.currentLocation.source
                          } · ${formatDateTimeBD(assignedRider.currentLocation.updatedAt)}`
                        : `${liveRiderCount} of ${riders.length} rider(s) sharing live GPS coordinates`}
                    </p>
                  </div>
                </div>
                {assignedRider?.currentLocation && (
                  <a
                    href={buildGoogleMapsPinUrl(
                      assignedRider.currentLocation.lat,
                      assignedRider.currentLocation.lng
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600/30 border border-amber-400/40 text-amber-200 hover:text-white"
                  >
                    <MapPin className="h-3 w-3" />
                    <span>Track Rider</span>
                  </a>
                )}
              </div>

              {/* Milestone Progress & Customer Coordinate Summary */}
              <div className="rounded-xl bg-[#030A1C]/90 border border-cyan-500/25 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Navigation className="h-4 w-4 text-cyan-400 shrink-0" />
                  <div>
                    <p className="font-semibold text-white">
                      {selectedOrder.customerLocation
                        ? `Customer Live Location: ${selectedOrder.customerLocation.lat.toFixed(
                            5
                          )}, ${selectedOrder.customerLocation.lng.toFixed(5)} (${
                            selectedOrder.customerLocation.source
                          })`
                        : `Latest Verified Event: ${latestEvent?.location || selectedOrder.branchName}`}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Progress: {progressPct}% ·{' '}
                      {latestEvent
                        ? `${latestEvent.newStatus} at ${formatDateTimeBD(latestEvent.timestamp)}`
                        : 'Awaiting courier scan'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {selectedOrder.customerLocation && (
                    <a
                      href={buildGoogleMapsNavigateUrl(
                        selectedOrder.customerLocation.lat,
                        selectedOrder.customerLocation.lng
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/30 border border-emerald-400/40 text-emerald-200 hover:text-white"
                    >
                      <Navigation className="h-3 w-3" />
                      <span>Navigate</span>
                    </a>
                  )}
                  {selectedOrder.shipments[0]?.trackingUrl && (
                    <a
                      href={selectedOrder.shipments[0].trackingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600/30 border border-blue-400/40 text-cyan-200 hover:text-white"
                    >
                      <span>Courier Portal</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Vertical Glowing Shipment Timeline */}
          <div className="lg:col-span-5 holo-panel rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <h2 className="font-display text-base font-bold text-white">
                Shipment Timeline
              </h2>
              <span className="text-xs font-mono text-cyan-300 tabular-nums">
                ETA: {formatDateTimeBD(selectedOrder.expectedDeliveryDate)}
              </span>
            </div>

            <div className="space-y-3">
              {selectedOrder.statusHistory.map((ev, idx) => (
                <div key={ev.id} className="flex items-start gap-3">
                  <div className="flex flex-col items-center mt-0.5">
                    <div className="h-7 w-7 rounded-full bg-emerald-500/25 border border-emerald-400 flex items-center justify-center">
                      <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                    </div>
                    {idx < selectedOrder.statusHistory.length - 1 && (
                      <div className="w-0.5 h-10 bg-gradient-to-b from-emerald-400/70 to-cyan-500/30 my-1" />
                    )}
                  </div>
                  <div className="flex-1 rounded-xl bg-[#040E28]/80 border border-cyan-500/20 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-white">{ev.newStatus}</p>
                      <span className="text-[11px] font-mono text-cyan-300 tabular-nums">
                        {formatDateTimeBD(ev.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-300">{ev.remarks}</p>
                    <p className="mt-1 text-[11px] text-slate-400 inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-cyan-400" />
                      <span>{ev.location || selectedOrder.branchName}</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="holo-panel rounded-2xl p-8 text-center text-sm text-slate-300">
          No shipments available to track.
        </div>
      )}
    </div>
  );
}
