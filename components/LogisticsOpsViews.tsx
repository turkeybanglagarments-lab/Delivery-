'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Banknote,
  Bike,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  MapPin,
  Phone,
  Plus,
  Radio,
  RotateCcw,
  ShieldAlert,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  Branch,
  CodCollection,
  CourierCompany,
  DeliveryChargeRule,
  DeliveryOrder,
  PaymentMethod,
  ReturnOrder,
  Rider,
  RiderLocation,
  UserAccount,
} from '@/lib/types';
import { formatBDT, formatDateTimeBD } from '@/lib/i18n';
import {
  CustomerLiveLocationMap,
  ordersToPinItems,
  ridersToPinItems,
} from './CustomerLiveLocationMap';
import { buildGoogleMapsPinUrl } from '@/lib/location-utils';
import { geocodeAddressViaProxy, requestBrowserGps } from '@/lib/maps-client';

export function RidersView({
  accessToken,
  mapsApiKey,
  user,
  riders,
  branches,
  orders,
  onRefresh,
  onRiderUpdated,
}: {
  accessToken: string;
  mapsApiKey: string;
  user: UserAccount;
  riders: Rider[];
  branches: Branch[];
  orders: DeliveryOrder[];
  onRefresh: () => void;
  onRiderUpdated?: (rider: Rider) => void;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [branchId, setBranchId] = useState(branches[0]?.id || 'br-dhaka');
  const [assignedArea, setAssignedArea] = useState('');
  const [vehicleType, setVehicleType] = useState<'Motorbike' | 'Delivery Van' | 'Covered Truck' | 'Cycle'>('Motorbike');
  const [vehicleNumber, setVehicleNumber] = useState('');

  const [selectedRiderId, setSelectedRiderId] = useState(riders[0]?.id || '');
  const effectiveRiderId = selectedRiderId || riders[0]?.id || '';
  const [watchingRiderId, setWatchingRiderId] = useState<string | null>(null);
  const [busyRiderId, setBusyRiderId] = useState<string | null>(null);
  const [allowMapClickPin, setAllowMapClickPin] = useState(false);
  const [riderNotice, setRiderNotice] = useState('');
  const watchIdRef = useRef<number | null>(null);

  const persistRiderLocation = useCallback(
    async (
      riderId: string,
      payload: {
        lat: number;
        lng: number;
        accuracyMeters?: number;
        speedKmh?: number;
        source: RiderLocation['source'];
        liveTrackingEnabled: boolean;
      }
    ) => {
      const res = await fetch('/api/riders', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          id: riderId,
          action: 'update_location',
          ...payload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update rider live location.');
      }
      if (data.rider) {
        onRiderUpdated?.(data.rider);
      } else {
        onRefresh();
      }
    },
    [accessToken, onRefresh, onRiderUpdated]
  );

  useEffect(() => {
    if (!watchingRiderId) {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    let lastSent = 0;
    const targetId = watchingRiderId;
    const id = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now();
        if (now - lastSent < 6000) return;
        lastSent = now;
        try {
          const speedVal =
            typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
              ? Number((pos.coords.speed * 3.6).toFixed(1))
              : undefined;
          await persistRiderLocation(targetId, {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracyMeters: Math.round(pos.coords.accuracy || 0),
            speedKmh: speedVal,
            source: 'Rider Live GPS',
            liveTrackingEnabled: true,
          });
          setRiderNotice('Rider live GPS stream is active & updating.');
        } catch (err) {
          setRiderNotice(err instanceof Error ? err.message : 'Unable to sync rider GPS.');
        }
      },
      () => {
        setRiderNotice('Unable to stream rider GPS. Check device location permission.');
        setWatchingRiderId(null);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
    watchIdRef.current = id;

    return () => {
      navigator.geolocation.clearWatch(id);
      watchIdRef.current = null;
    };
  }, [watchingRiderId, persistRiderLocation]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/riders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        name,
        mobile,
        branchId,
        assignedArea,
        vehicleType,
        vehicleNumber,
      }),
    });
    if (res.ok) {
      setShowAdd(false);
      setName('');
      setMobile('');
      onRefresh();
    }
  };

  const toggleActive = async (rider: Rider) => {
    await fetch('/api/riders', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ id: rider.id, active: !rider.active }),
    });
    onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Rider & Fleet Management
          </h1>
          <p className="text-xs text-slate-400">
            Active delivery personnel, vehicles, licenses & assigned routes
          </p>
        </div>
        {['Super Admin', 'Admin', 'Manager', 'Delivery Manager'].includes(user.role) && (
          <button
            type="button"
            onClick={() => setShowAdd(!showAdd)}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4" />
            <span>Add Rider</span>
          </button>
        )}
      </div>

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="holo-panel rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Rider Name *"
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          />
          <input
            type="text"
            required
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="Mobile Number *"
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          />
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={assignedArea}
            onChange={(e) => setAssignedArea(e.target.value)}
            placeholder="Assigned Area"
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          />
          <select
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value as Rider['vehicleType'])}
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          >
            <option value="Motorbike">Motorbike</option>
            <option value="Delivery Van">Delivery Van</option>
            <option value="Covered Truck">Covered Truck</option>
            <option value="Cycle">Cycle</option>
          </select>
          <div className="flex gap-2">
            <input
              type="text"
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              placeholder="Vehicle No."
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
            />
            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 text-xs font-semibold text-white"
            >
              Save
            </button>
          </div>
        </form>
      )}

      {riderNotice && (
        <div className="rounded-xl bg-cyan-950/70 border border-cyan-400/40 px-3.5 py-2 text-xs text-cyan-200 flex items-center justify-between gap-2">
          <span>{riderNotice}</span>
          <button type="button" onClick={() => setRiderNotice('')}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Live Rider Location Fleet Map */}
      <div className="holo-card-elevated rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Bike className="h-4 w-4" />
              <span>
                Rider Live Fleet Map ({riders.filter((r) => Boolean(r.currentLocation)).length}/
                {riders.length} riders live)
              </span>
            </p>
            <p className="text-[11px] text-slate-400">
              See exact real-time positions of active delivery riders & assigned parcels
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={effectiveRiderId}
              onChange={(e) => setSelectedRiderId(e.target.value)}
              aria-label="Select rider for map pin"
              className="min-h-[36px] px-2.5 rounded-lg bg-[#040E28] border border-cyan-500/30 text-xs text-white"
            >
              {riders.length === 0 ? (
                <option value="">No riders added yet</option>
              ) : (
                riders.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.assignedArea || r.branchName})
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={!effectiveRiderId}
              onClick={() => setAllowMapClickPin((v) => !v)}
              className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold disabled:opacity-50 ${
                allowMapClickPin
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                  : 'holo-panel text-slate-300 hover:text-white'
              }`}
            >
              {allowMapClickPin ? 'Tap Map Active (Click Rider Pin)' : 'Pin Rider on Map'}
            </button>
          </div>
        </div>

        <CustomerLiveLocationMap
          apiKey={mapsApiKey}
          parcels={ordersToPinItems(orders)}
          riders={ridersToPinItems(riders)}
          selectedRiderId={effectiveRiderId || undefined}
          allowMapClickPin={allowMapClickPin && Boolean(effectiveRiderId)}
          heightClass="h-[260px] sm:h-[320px]"
          onSelectRider={(id) => setSelectedRiderId(id)}
          onMapClickCoordinates={async (coords) => {
            if (!effectiveRiderId) return;
            setBusyRiderId(effectiveRiderId);
            setRiderNotice('');
            try {
              await persistRiderLocation(effectiveRiderId, {
                lat: coords.lat,
                lng: coords.lng,
                source: 'Dispatch Pin',
                liveTrackingEnabled: false,
              });
              const r = riders.find((item) => item.id === effectiveRiderId);
              setRiderNotice(`Pinned ${r?.name || 'Rider'} location from map click.`);
            } catch (err) {
              setRiderNotice(err instanceof Error ? err.message : 'Unable to pin rider.');
            } finally {
              setBusyRiderId(null);
            }
          }}
        />
      </div>

      {riders.length === 0 ? (
        <div className="holo-panel rounded-2xl p-8 text-center space-y-2">
          <Users className="h-8 w-8 text-cyan-400 mx-auto" />
          <p className="text-sm font-semibold text-white">No riders added yet</p>
          <p className="text-xs text-slate-400">
            Click Add Rider above to register your delivery riders and track their live GPS location.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {riders.map((r) => {
          const assignedCount = orders.filter((o) => o.riderId === r.id).length;
          const isWatching = watchingRiderId === r.id;
          return (
            <div key={r.id} className="holo-card-elevated rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-xl bg-blue-600/25 border border-cyan-400/30 flex items-center justify-center">
                    <Users className="h-5 w-5 text-cyan-300" />
                  </div>
                  <div>
                    <p className="font-display text-base font-bold text-white">{r.name}</p>
                    <p className="text-[11px] font-mono text-cyan-300">{r.employeeId}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleActive(r)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                    r.active
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {r.active ? 'Active' : 'Inactive'}
                </button>
              </div>

              <div className="text-xs text-slate-300 space-y-1">
                <p>Branch: {r.branchName}</p>
                <p>Area: {r.assignedArea}</p>
                <p className="font-mono text-[11px] text-slate-400">
                  {r.vehicleType} · {r.vehicleNumber} · {r.licenseNumber}
                </p>
              </div>

              {/* Rider Live GPS Strip */}
              <div className="rounded-xl bg-[#040E28]/90 border border-cyan-500/20 p-2.5 space-y-2 text-[11px]">
                {r.currentLocation ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-amber-300 font-semibold">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            r.currentLocation.liveTrackingEnabled
                              ? 'bg-emerald-400 animate-pulse'
                              : 'bg-amber-400'
                          }`}
                        />
                        {r.currentLocation.lat.toFixed(4)}, {r.currentLocation.lng.toFixed(4)}
                      </span>
                      <a
                        href={buildGoogleMapsPinUrl(r.currentLocation.lat, r.currentLocation.lng)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-cyan-300 hover:text-white underline inline-flex items-center gap-0.5"
                      >
                        <span>View Map</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      {r.currentLocation.source}
                      {r.currentLocation.speedKmh !== undefined
                        ? ` · ${r.currentLocation.speedKmh} km/h`
                        : ''}
                      {' · '}
                      {formatDateTimeBD(r.currentLocation.updatedAt)}
                    </p>
                  </div>
                ) : (
                  <p className="text-slate-400 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    <span>Live GPS not shared yet</span>
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busyRiderId === r.id}
                    onClick={async () => {
                      setRiderNotice('');
                      setBusyRiderId(r.id);
                      try {
                        const gps = await requestBrowserGps();
                        await persistRiderLocation(r.id, {
                          ...gps,
                          source: 'Rider Live GPS',
                          liveTrackingEnabled: true,
                        });
                        setSelectedRiderId(r.id);
                        setRiderNotice(`Updated live GPS for ${r.name}.`);
                      } catch (err) {
                        setRiderNotice(
                          err instanceof Error ? err.message : 'Unable to capture live GPS.'
                        );
                      } finally {
                        setBusyRiderId(null);
                      }
                    }}
                    className="px-2 py-1 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:text-white inline-flex items-center gap-1"
                  >
                    <Crosshair className="h-3 w-3" />
                    <span>{busyRiderId === r.id ? 'Saving...' : 'Live GPS'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!isWatching && (typeof navigator === 'undefined' || !navigator.geolocation)) {
                        setRiderNotice('GPS geolocation is not supported on this device.');
                        return;
                      }
                      setSelectedRiderId(r.id);
                      setWatchingRiderId(isWatching ? null : r.id);
                    }}
                    className={`px-2 py-1 rounded-md border inline-flex items-center gap-1 ${
                      isWatching
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                        : 'bg-slate-800 border-cyan-500/30 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Radio className={`h-3 w-3 ${isWatching ? 'animate-pulse text-emerald-400' : ''}`} />
                    <span>{isWatching ? 'Live On' : 'Live Watch'}</span>
                  </button>

                  {mapsApiKey && (
                    <button
                      type="button"
                      disabled={busyRiderId === r.id}
                      onClick={async () => {
                        setRiderNotice('');
                        setBusyRiderId(r.id);
                        try {
                          const geo = await geocodeAddressViaProxy(
                            `${r.assignedArea}, ${r.branchName}, Bangladesh`,
                            accessToken
                          );
                          await persistRiderLocation(r.id, {
                            lat: geo.lat,
                            lng: geo.lng,
                            source: 'Address Geocode',
                            liveTrackingEnabled: false,
                          });
                          setSelectedRiderId(r.id);
                          setRiderNotice(`Pinned ${r.name} near ${r.assignedArea}.`);
                        } catch (err) {
                          setRiderNotice(
                            err instanceof Error ? err.message : 'Could not locate rider area.'
                          );
                        } finally {
                          setBusyRiderId(null);
                        }
                      }}
                      className="px-2 py-1 rounded-md bg-blue-600/25 border border-blue-400/40 text-blue-200 hover:text-white inline-flex items-center gap-1"
                    >
                      <MapPin className="h-3 w-3" />
                      <span>Locate Area</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-cyan-500/15 text-xs">
                <div>
                  <span className="text-slate-400">Assigned Orders:</span>{' '}
                  <span className="font-mono font-bold text-white">{assignedCount}</span>
                </div>
                <div>
                  <span className="text-slate-400">COD Today:</span>{' '}
                  <span className="font-mono font-bold text-emerald-300">
                    {formatBDT(r.codCollectedToday)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <a
                  href={`tel:${r.mobile}`}
                  className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600/25 border border-blue-400/30 text-xs font-semibold text-blue-200 hover:text-white"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>Call</span>
                </a>
                <a
                  href={`https://wa.me/${r.whatsappNumber.replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600/25 border border-emerald-400/30 text-xs font-semibold text-emerald-200 hover:text-white"
                >
                  <span>WhatsApp</span>
                </a>
              </div>
            </div>
          );
          })}
        </div>
      )}
    </div>
  );
}

export function CouriersView({
  accessToken,
  couriers,
  onRefresh,
}: {
  accessToken: string;
  couriers: CourierCompany[];
  onRefresh: () => void;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [trackingUrlTemplate, setTrackingUrlTemplate] = useState('');
  const [deliveryCharge, setDeliveryCharge] = useState('120');
  const [msg, setMsg] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/couriers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        name,
        apiBaseUrl,
        apiKey,
        apiSecret,
        trackingUrlTemplate,
        deliveryCharge: Number(deliveryCharge) || 100,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg(data.error || 'Failed to add courier');
    } else {
      setShowAdd(false);
      setName('');
      setApiBaseUrl('');
      setApiKey('');
      setApiSecret('');
      onRefresh();
    }
  };

  const toggleActive = async (c: CourierCompany) => {
    await fetch('/api/couriers', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ id: c.id, active: !c.active }),
    });
    onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Courier Service Management
          </h1>
          <p className="text-xs text-slate-400">
            Pathao, Sundarban, Jononi, AJR, FedEx · API secrets masked on server
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(!showAdd)}
          className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-semibold text-white"
        >
          <Plus className="h-4 w-4" />
          <span>Add Courier</span>
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="holo-panel rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Courier Company Name *"
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          />
          <input
            type="url"
            value={apiBaseUrl}
            onChange={(e) => setApiBaseUrl(e.target.value)}
            placeholder="API Base URL (optional)"
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          />
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="API Key (stored masked, never shown)"
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          />
          <input
            type="password"
            value={apiSecret}
            onChange={(e) => setApiSecret(e.target.value)}
            placeholder="API Secret (stored masked, never shown)"
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          />
          <input
            type="text"
            value={trackingUrlTemplate}
            onChange={(e) => setTrackingUrlTemplate(e.target.value)}
            placeholder="Manual Tracking URL e.g. https://.../{tracking}"
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          />
          <div className="flex gap-2">
            <input
              type="number"
              value={deliveryCharge}
              onChange={(e) => setDeliveryCharge(e.target.value)}
              placeholder="Base Charge ৳"
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
            />
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 text-xs font-semibold text-white"
            >
              Save Courier
            </button>
          </div>
          {msg && <p className="sm:col-span-2 text-xs text-rose-300">{msg}</p>}
        </form>
      )}

      {couriers.length === 0 ? (
        <div className="holo-panel rounded-2xl p-8 text-center space-y-2">
          <Truck className="h-8 w-8 text-cyan-400 mx-auto" />
          <p className="text-sm font-semibold text-white">No courier partners added yet</p>
          <p className="text-xs text-slate-400">
            Click Add Courier above to configure external courier companies and tracking URLs.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {couriers.map((c) => (
            <div key={c.id} className="holo-card-elevated rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-cyan-500/20 border border-cyan-400/30 flex items-center justify-center">
                    <Truck className="h-5 w-5 text-cyan-300" />
                  </div>
                  <div>
                    <p className="font-display text-base font-bold text-white">{c.name}</p>
                    <p className="text-[11px] font-mono text-cyan-300">
                      {c.code} · {c.integrationMode}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleActive(c)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                    c.active
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {c.active ? 'Active' : 'Inactive'}
                </button>
              </div>

              <p className="text-xs text-slate-300">Service Area: {c.serviceArea}</p>

              <div className="grid grid-cols-4 gap-2 text-xs font-mono tabular-nums pt-2 border-t border-cyan-500/15">
                <div>
                  <p className="text-[10px] text-slate-400">Delivery</p>
                  <p className="text-white font-bold">{formatBDT(c.deliveryCharge)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">COD %</p>
                  <p className="text-cyan-300 font-bold">{c.codChargePercent}%</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Return</p>
                  <p className="text-amber-300 font-bold">{formatBDT(c.returnCharge)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Pickup</p>
                  <p className="text-slate-200 font-bold">{formatBDT(c.pickupCharge)}</p>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                <span>
                  Credentials:{' '}
                  {c.hasApiKey ? 'Configured (Masked)' : 'Manual Booking / Tracking URL'}
                </span>
                {c.trackingUrlTemplate && (
                  <a
                    href={c.trackingUrlTemplate.replace('{tracking}', 'TRK-000000')}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-cyan-300 hover:text-white"
                  >
                    <span>Tracking URL</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CodSettlementView({
  accessToken,
  user,
  collections,
  orders,
  onRefresh,
}: {
  accessToken: string;
  user: UserAccount;
  collections: CodCollection[];
  orders: DeliveryOrder[];
  onRefresh: () => void;
}) {
  const [selectedOrderId, setSelectedOrderId] = useState(orders[0]?.id || '');
  const effectiveOrderId = selectedOrderId || orders[0]?.id || '';
  const [collectedAmount, setCollectedAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [msg, setMsg] = useState('');

  const totalCod = collections.reduce((s, c) => s + c.expectedCod, 0);
  const totalCollected = collections.reduce((s, c) => s + c.collectedAmount, 0);
  const totalExpectedSettle = collections.reduce((s, c) => s + c.expectedSettlement, 0);
  const totalActualSettle = collections.reduce((s, c) => s + c.actualSettlement, 0);
  const totalDiff = totalExpectedSettle - totalActualSettle;

  const canVerify = ['Super Admin', 'Admin', 'Manager', 'Accounts Officer'].includes(
    user.role
  );

  const handleRecordCod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveOrderId) return;
    setMsg('');
    const res = await fetch('/api/cod', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        orderId: effectiveOrderId,
        collectedAmount: Number(collectedAmount) || 0,
        paymentMethod,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg(data.error || 'Failed to record COD');
    else {
      setCollectedAmount('');
      setMsg(`Receipt ${data.collection.receiptNumber} generated.`);
      onRefresh();
    }
  };

  const handleVerify = async (c: CodCollection) => {
    setMsg('');
    const res = await fetch('/api/cod', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        id: c.id,
        actualSettlement: c.expectedSettlement,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg(data.error || 'Verification failed');
    else {
      setMsg(`Settlement verified for ${c.receiptNumber}`);
      onRefresh();
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">
          COD & Payment Reconciliation
        </h1>
        <p className="text-xs text-slate-400">
          Cash, Bank, bKash, Nagad, Rocket, Card & Bangla QR · Unverified settlements cannot be closed
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total COD', val: formatBDT(totalCod), cls: 'text-white' },
          { label: 'Collected', val: formatBDT(totalCollected), cls: 'text-emerald-300' },
          { label: 'Expected Settle', val: formatBDT(totalExpectedSettle), cls: 'text-cyan-300' },
          { label: 'Actual Settled', val: formatBDT(totalActualSettle), cls: 'text-blue-300' },
          { label: 'Difference', val: formatBDT(totalDiff), cls: 'text-amber-300' },
        ].map((kpi) => (
          <div key={kpi.label} className="holo-panel rounded-2xl p-3.5">
            <p className="text-[11px] text-slate-400">{kpi.label}</p>
            <p className={`font-mono text-base font-bold tabular-nums mt-1 ${kpi.cls}`}>
              {kpi.val}
            </p>
          </div>
        ))}
      </div>

      {/* Record Collection Form */}
      <form
        onSubmit={handleRecordCod}
        className="holo-panel rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Order</label>
          <select
            value={effectiveOrderId}
            onChange={(e) => setSelectedOrderId(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          >
            {orders.length === 0 ? (
              <option value="">No orders available</option>
            ) : (
              orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.deliveryOrderId} · {o.customerName}
                </option>
              ))
            )}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Collected Amount (৳)</label>
          <input
            type="number"
            required
            min={1}
            value={collectedAmount}
            onChange={(e) => setCollectedAmount(e.target.value)}
            placeholder="0"
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white font-mono"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Method</label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          >
            {['Cash', 'Bank', 'bKash', 'Nagad', 'Rocket', 'Card', 'Bangla QR'].map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={orders.length === 0}
          className="min-h-[42px] rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-bold text-white disabled:opacity-50"
        >
          Record Receipt
        </button>
      </form>

      {msg && (
        <div className="rounded-xl bg-cyan-950/70 border border-cyan-400/40 px-4 py-2.5 text-xs text-cyan-200">
          {msg}
        </div>
      )}

      {/* COD Collections List */}
      <div className="space-y-3">
        {collections.length === 0 && (
          <div className="holo-panel rounded-2xl p-8 text-center space-y-2">
            <Banknote className="h-8 w-8 text-cyan-400 mx-auto" />
            <p className="text-sm font-semibold text-white">No COD collections recorded yet</p>
            <p className="text-xs text-slate-400">
              Create a delivery order and record COD collections above to track settlements.
            </p>
          </div>
        )}
        {collections.map((c) => (
          <div
            key={c.id}
            className="holo-card-elevated rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Banknote className="h-4 w-4 text-rose-300" />
                <span className="font-mono text-sm font-bold text-white">
                  {c.receiptNumber}
                </span>
                <span className="text-xs text-cyan-300 font-mono">{c.deliveryOrderId}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                    c.status === 'Settlement Verified'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {c.status}
                </span>
              </div>
              <p className="text-xs text-slate-300">
                {c.customerName} · {c.collectedByType}: {c.collectedByName} · Method:{' '}
                <span className="text-white font-semibold">{c.paymentMethod}</span>
              </p>
              <p className="text-[11px] text-slate-400">
                {formatDateTimeBD(c.createdAt)} · {c.remarks}
              </p>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right font-mono text-xs tabular-nums">
                <p className="text-emerald-300 font-bold">
                  Collected: {formatBDT(c.collectedAmount)}
                </p>
                <p className="text-slate-400">
                  Courier Chg: {formatBDT(c.courierCharge)} · Diff: {formatBDT(c.difference)}
                </p>
              </div>
              {canVerify && c.status !== 'Settlement Verified' && (
                <button
                  type="button"
                  onClick={() => handleVerify(c)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Verify Settle</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChargesView({
  accessToken,
  user,
  chargeRules,
  onRefresh,
}: {
  accessToken: string;
  user: UserAccount;
  chargeRules: DeliveryChargeRule[];
  onRefresh: () => void;
}) {
  const canEdit = ['Super Admin', 'Admin', 'Manager'].includes(user.role);
  const [ruleName, setRuleName] = useState('');
  const [areaZone, setAreaZone] = useState('Dhaka Metro');
  const [customerCharge, setCustomerCharge] = useState('100');
  const [actualCourierCharge, setActualCourierCharge] = useState('70');
  const [msg, setMsg] = useState('');

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/charges', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        ruleName,
        areaZone,
        customerCharge: Number(customerCharge) || 0,
        actualCourierCharge: Number(actualCourierCharge) || 0,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg(data.error || 'Error');
    else {
      setRuleName('');
      setMsg('Delivery charge rule added & audited.');
      onRefresh();
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">
          Delivery Charge & Profit/Loss Matrix
        </h1>
        <p className="text-xs text-slate-400">
          Customer Delivery Charge vs Actual Courier Charge · All edits logged in Audit Trail
        </p>
      </div>

      {canEdit && (
        <form
          onSubmit={handleAddRule}
          className="holo-panel rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <input
            type="text"
            required
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            placeholder="Rule Name *"
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          />
          <input
            type="text"
            value={areaZone}
            onChange={(e) => setAreaZone(e.target.value)}
            placeholder="Area / Zone"
            className="min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          />
          <div className="flex gap-2">
            <input
              type="number"
              value={customerCharge}
              onChange={(e) => setCustomerCharge(e.target.value)}
              placeholder="Cust ৳"
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white font-mono"
            />
            <input
              type="number"
              value={actualCourierCharge}
              onChange={(e) => setActualCourierCharge(e.target.value)}
              placeholder="Courier ৳"
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white font-mono"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-bold text-white"
          >
            Add Tariff Rule
          </button>
        </form>
      )}

      {msg && (
        <div className="rounded-xl bg-cyan-950/60 border border-cyan-400/40 px-4 py-2 text-xs text-cyan-200">
          {msg}
        </div>
      )}

      {chargeRules.length === 0 ? (
        <div className="holo-panel rounded-2xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-white">No delivery charge rules added yet</p>
          <p className="text-xs text-slate-400">
            Add a tariff rule above to track customer charges versus actual courier costs.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {chargeRules.map((rule) => {
            const profitLoss =
              rule.customerCharge - rule.actualCourierCharge - rule.extraCost;
            return (
              <div key={rule.id} className="holo-card-elevated rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-bold text-white">
                      {rule.ruleName}
                    </p>
                    <p className="text-xs text-slate-400">
                      {rule.areaZone} · {rule.branchName} · {rule.courierName}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-blue-500/20 text-cyan-300 text-[11px] font-semibold">
                    {rule.chargeType}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 text-xs font-mono tabular-nums pt-2 border-t border-cyan-500/15">
                  <div>
                    <p className="text-[10px] text-slate-400">Customer</p>
                    <p className="text-white font-bold">{formatBDT(rule.customerCharge)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400">Courier Cost</p>
                    <p className="text-slate-200 font-bold">
                      {formatBDT(rule.actualCourierCharge)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400">Return Chg</p>
                    <p className="text-amber-300 font-bold">{formatBDT(rule.returnCharge)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400">Net P/L</p>
                    <p
                      className={`font-bold ${
                        profitLoss >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {profitLoss >= 0 ? `+${formatBDT(profitLoss)}` : formatBDT(profitLoss)}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Updated by {rule.updatedBy} · {formatDateTimeBD(rule.updatedAt)}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ReturnsView({
  accessToken,
  user,
  returns,
  onRefresh,
}: {
  accessToken: string;
  user: UserAccount;
  returns: ReturnOrder[];
  onRefresh: () => void;
}) {
  const canInspect = ['Super Admin', 'Admin', 'Manager', 'Delivery Manager'].includes(
    user.role
  );
  const [msg, setMsg] = useState('');

  const advanceReturn = async (ret: ReturnOrder, status: ReturnOrder['status']) => {
    const res = await fetch('/api/returns', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ id: ret.id, status }),
    });
    if (res.ok) onRefresh();
  };

  const inspectReturn = async (
    ret: ReturnOrder,
    inspectionResult: 'Approved for Restock' | 'Damaged / Scrap'
  ) => {
    setMsg('');
    const res = await fetch('/api/returns', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        id: ret.id,
        action: 'inspect',
        inspectionResult,
        paymentAdjusted: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg(data.error || 'Inspection failed');
    else {
      setMsg(`${ret.returnNumber} inspected: ${inspectionResult}`);
      onRefresh();
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">
          Failed Delivery & Return Inspection
        </h1>
        <p className="text-xs text-slate-400">
          Inventory is never restocked until returned goods arrive at branch and pass inspection
        </p>
      </div>

      {msg && (
        <div className="rounded-xl bg-cyan-950/70 border border-cyan-400/40 px-4 py-2.5 text-xs text-cyan-200">
          {msg}
        </div>
      )}

      <div className="space-y-3">
        {returns.length === 0 && (
          <div className="holo-panel rounded-2xl p-8 text-center space-y-2">
            <RotateCcw className="h-8 w-8 text-cyan-400 mx-auto" />
            <p className="text-sm font-semibold text-white">No failed deliveries or returns logged yet</p>
            <p className="text-xs text-slate-400">
              Any failed or returned deliveries will appear here for branch inspection.
            </p>
          </div>
        )}
        {returns.map((ret) => (
          <div key={ret.id} className="holo-card-elevated rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <RotateCcw className="h-5 w-5 text-amber-300 shrink-0" />
                <div>
                  <p className="font-mono text-sm font-bold text-white">
                    {ret.returnNumber} · {ret.deliveryOrderId}
                  </p>
                  <p className="text-xs text-slate-300">
                    {ret.customerName} · {ret.branchName} · Qty: {ret.returnQuantity}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-xs font-semibold text-amber-200">
                {ret.status}
              </span>
            </div>

            <div className="flex flex-wrap gap-3 text-xs text-slate-300">
              <span>Reason: {ret.reason}</span>
              <span>·</span>
              <span>Condition: {ret.condition}</span>
              <span>·</span>
              <span className={ret.inventoryRestocked ? 'text-emerald-300' : 'text-slate-400'}>
                Inventory Restocked: {ret.inventoryRestocked ? 'Yes (Verified)' : 'Pending Inspection'}
              </span>
            </div>

            {canInspect && ret.status !== 'Inspected' && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-cyan-500/15">
                {ret.status !== 'Returned to Branch' && (
                  <button
                    type="button"
                    onClick={() => advanceReturn(ret, 'Returned to Branch')}
                    className="min-h-[38px] px-3 rounded-xl holo-panel text-xs font-semibold text-cyan-300"
                  >
                    Mark Received at Branch
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => inspectReturn(ret, 'Approved for Restock')}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Inspect & Approve Restock</span>
                </button>
                <button
                  type="button"
                  onClick={() => inspectReturn(ret, 'Damaged / Scrap')}
                  className="min-h-[38px] px-3.5 rounded-xl bg-rose-600/80 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  <span>Mark Damaged / Scrap</span>
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
