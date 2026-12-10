'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  Clock,
  Crosshair,
  MapPin,
  PackageCheck,
  Radio,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { CustomerLiveLocationMap } from './CustomerLiveLocationMap';
import { formatDateTimeBD } from '@/lib/i18n';
import { CustomerLocation, Language } from '@/lib/types';
import { requestBrowserGps } from '@/lib/maps-client';

interface PublicTrackingResult {
  deliveryOrderId: string;
  trackingNumber: string;
  orderStatus: string;
  courierName: string;
  branchName?: string;
  expectedDeliveryDate: string;
  areaZone: string;
  customerLocation?: CustomerLocation | null;
  riderLocation?: {
    lat: number;
    lng: number;
    updatedAt: string;
    riderName: string;
    vehicleType: string;
    liveTrackingEnabled: boolean;
  } | null;
  deliveredConfirmation: {
    deliveredAt: string;
    receiverName: string;
  } | null;
  timeline: Array<{
    status: string;
    timestamp: string;
    location: string;
    remarks: string;
  }>;
}

export function CustomerPortalView({
  lang,
  mapsApiKey,
  onBack,
}: {
  lang: Language;
  mapsApiKey: string;
  onBack: () => void;
}) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PublicTrackingResult | null>(null);
  const [sharingLive, setSharingLive] = useState(false);
  const [liveConsentOn, setLiveConsentOn] = useState(false);
  const [shareMsg, setShareMsg] = useState('');
  const watchRef = useRef<number | null>(null);

  const sendLiveLocationToParcel = useCallback(
    async (
      trackingNumber: string,
      coords: { lat: number; lng: number; accuracyMeters?: number },
      liveSharingEnabled: boolean
    ) => {
      const res = await fetch('/api/tracking/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackingNumber,
          lat: coords.lat,
          lng: coords.lng,
          accuracyMeters: coords.accuracyMeters,
          liveSharingEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not update parcel live location.');
      }
      setResult(data.tracking);
    },
    []
  );

  useEffect(() => {
    if (!liveConsentOn || !result?.trackingNumber) {
      if (watchRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    const trackingNum = result.trackingNumber;
    let lastSent = 0;
    const id = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now();
        if (now - lastSent < 6000) return;
        lastSent = now;
        try {
          await sendLiveLocationToParcel(
            trackingNum,
            {
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
              accuracyMeters: Math.round(pos.coords.accuracy || 0),
            },
            true
          );
          setShareMsg(
            lang === 'bn'
              ? 'লাইভ GPS লোকেশন নিয়মিত আপডেট হচ্ছে।'
              : 'Live GPS location is actively syncing with your parcel.'
          );
        } catch (err) {
          setShareMsg(err instanceof Error ? err.message : 'Unable to share live GPS.');
        }
      },
      () => {
        setShareMsg('GPS permission denied or unavailable.');
        setLiveConsentOn(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
    watchRef.current = id;

    return () => {
      navigator.geolocation.clearWatch(id);
      watchRef.current = null;
    };
  }, [liveConsentOn, result?.trackingNumber, lang, sendLiveLocationToParcel]);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch(
        `/api/tracking/public?q=${encodeURIComponent(query.trim())}`
      );
      const data = await res.json();
      if (!res.ok) {
        setResult(null);
        setError(data.error || 'Shipment not found.');
      } else {
        setResult(data.tracking);
      }
    } catch {
      setError('Unable to reach tracking service.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#030A1C] cyber-grid-bg text-slate-100 px-4 py-6 sm:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] inline-flex items-center gap-2 px-3 py-2 rounded-xl holo-panel text-sm font-medium text-cyan-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{lang === 'bn' ? 'ফিরে যান' : 'Back'}</span>
          </button>
          <div className="flex items-center gap-2.5">
            <BrandLogo size={36} />
            <div className="text-right">
              <p className="font-display text-sm font-bold text-white">
                Turkey Bangla Garments Ltd.
              </p>
              <p className="text-xs text-cyan-300">
                {lang === 'bn' ? 'কাস্টমার ট্র্যাকিং পোর্টাল' : 'Customer Tracking Portal'}
              </p>
            </div>
          </div>
        </div>

        <div className="holo-card-elevated rounded-2xl p-5 sm:p-6">
          <h1 className="font-display text-2xl font-bold text-white">
            {lang === 'bn' ? 'আপনার শিপমেন্ট ট্র্যাক করুন' : 'Track Your Shipment'}
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            {lang === 'bn'
              ? 'অর্ডার নম্বর, ট্র্যাকিং নম্বর অথবা ভেরিফায়েড মোবাইল নম্বর দিয়ে খুঁজুন।'
              : 'Search using your Order Number, Tracking Number, or Verified Mobile Number.'}
          </p>

          <form onSubmit={handleSearch} className="mt-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-cyan-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Order ID, Tracking Number, or Mobile"
                className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[46px] px-6 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-sm font-semibold text-white hover:brightness-110 transition-all whitespace-nowrap shrink-0"
            >
              {loading
                ? lang === 'bn'
                  ? 'খুঁজছে...'
                  : 'Searching...'
                : lang === 'bn'
                ? 'ট্র্যাক করুন'
                : 'Track Order'}
            </button>
          </form>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        {result && (
          <div className="holo-panel rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-cyan-500/20">
              <div>
                <p className="text-xs text-slate-400">Tracking Number</p>
                <p className="font-mono text-xl font-bold text-white tabular-nums">
                  {result.trackingNumber}
                </p>
                <p className="mt-1 text-xs text-slate-300">
                  Order: <span className="font-mono text-cyan-300">{result.deliveryOrderId}</span> ·{' '}
                  {result.areaZone}
                </p>
              </div>
              <div className="text-right">
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-semibold">
                  <Truck className="h-3.5 w-3.5" />
                  <span>{result.orderStatus}</span>
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  Courier: <span className="text-slate-200">{result.courierName}</span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#040E28]/80 border border-cyan-500/20 p-3.5 flex items-center gap-3">
                <Clock className="h-5 w-5 text-cyan-400 shrink-0" />
                <div>
                  <p className="text-xs text-slate-400">Expected Delivery</p>
                  <p className="text-sm font-semibold text-white tabular-nums">
                    {formatDateTimeBD(result.expectedDeliveryDate)}
                  </p>
                </div>
              </div>
              <div className="rounded-xl bg-[#040E28]/80 border border-cyan-500/20 p-3.5 flex items-center gap-3">
                <PackageCheck className="h-5 w-5 text-emerald-400 shrink-0" />
                <div>
                  <p className="text-xs text-slate-400">Delivery Confirmation</p>
                  <p className="text-sm font-semibold text-white">
                    {result.deliveredConfirmation
                      ? `Received by ${result.deliveredConfirmation.receiverName}`
                      : 'In Progress'}
                  </p>
                </div>
              </div>
            </div>

            {/* Customer Live GPS Sharing & Interactive Map */}
            <div className="rounded-2xl bg-[#040E28]/85 border border-cyan-500/25 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-emerald-400" />
                    <span>
                      {lang === 'bn'
                        ? 'কাস্টমার লাইভ লোকেশন শেয়ার'
                        : 'Customer Live Location'}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {result.customerLocation
                      ? `Pinned: ${result.customerLocation.lat.toFixed(5)}, ${result.customerLocation.lng.toFixed(5)} (${formatDateTimeBD(result.customerLocation.sharedAt)})`
                      : lang === 'bn'
                      ? 'ডেলিভারি রাইডারকে আপনার সঠিক লাইভ GPS লোকেশন পাঠান।'
                      : 'Share your live GPS pin so your delivery rider finds you faster.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={sharingLive}
                    onClick={async () => {
                      setShareMsg('');
                      setSharingLive(true);
                      try {
                        const gps = await requestBrowserGps();
                        await sendLiveLocationToParcel(result.trackingNumber, gps, true);
                        setShareMsg(
                          lang === 'bn'
                            ? 'আপনার লাইভ GPS লোকেশন পার্সেলে যুক্ত হয়েছে।'
                            : 'Your live GPS location has been attached to this parcel.'
                        );
                      } catch (err) {
                        setShareMsg(
                          err instanceof Error ? err.message : 'Unable to capture live GPS.'
                        );
                      } finally {
                        setSharingLive(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>
                      {sharingLive
                        ? '...'
                        : lang === 'bn'
                        ? 'লাইভ GPS পাঠান'
                        : 'Share My Live GPS'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!liveConsentOn && (typeof navigator === 'undefined' || !navigator.geolocation)) {
                        setShareMsg('GPS geolocation is not available on this device.');
                        return;
                      }
                      setLiveConsentOn((v) => !v);
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 ${
                      liveConsentOn
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                        : 'bg-slate-800/80 border-cyan-500/30 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Radio className={`h-3.5 w-3.5 ${liveConsentOn ? 'animate-pulse text-emerald-400' : ''}`} />
                    <span>
                      {liveConsentOn
                        ? lang === 'bn'
                          ? 'লাইভ শেয়ার চালু (বন্ধ করুন)'
                          : 'Stop Live Sharing'
                        : lang === 'bn'
                        ? 'অটো লাইভ শেয়ার'
                        : 'Auto Live Share'}
                    </span>
                  </button>
                </div>
              </div>

              {shareMsg && (
                <p className="text-xs text-cyan-200 bg-cyan-950/60 border border-cyan-400/30 rounded-lg px-3 py-1.5">
                  {shareMsg}
                </p>
              )}

              {result.riderLocation && (
                <div className="rounded-xl bg-[#030A1C]/90 border border-amber-500/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-amber-200 font-semibold flex items-center gap-2">
                    <Bike className="h-4 w-4 text-amber-400 shrink-0" />
                    <span>
                      Rider ({result.riderLocation.riderName} · {result.riderLocation.vehicleType}) Live Location Active
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-amber-300">
                    {result.riderLocation.lat.toFixed(4)}, {result.riderLocation.lng.toFixed(4)} ·{' '}
                    {formatDateTimeBD(result.riderLocation.updatedAt)}
                  </span>
                </div>
              )}

              {(result.customerLocation || result.riderLocation) && (
                <CustomerLiveLocationMap
                  apiKey={mapsApiKey}
                  heightClass="h-[250px]"
                  parcels={
                    result.customerLocation
                      ? [
                          {
                            id: result.deliveryOrderId,
                            deliveryOrderId: result.deliveryOrderId,
                            customerName: 'Delivery Pin',
                            areaZone: result.areaZone,
                            status: result.orderStatus,
                            lat: result.customerLocation.lat,
                            lng: result.customerLocation.lng,
                            accuracyMeters: result.customerLocation.accuracyMeters,
                            source: result.customerLocation.source,
                            sharedAt: result.customerLocation.sharedAt,
                            liveSharingEnabled: result.customerLocation.liveSharingEnabled,
                          },
                        ]
                      : []
                  }
                  riders={
                    result.riderLocation
                      ? [
                          {
                            id: `pub-rider-${result.deliveryOrderId}`,
                            employeeId: 'RIDER',
                            name: result.riderLocation.riderName,
                            mobile: '',
                            vehicleType: result.riderLocation.vehicleType,
                            vehicleNumber: '',
                            branchName: result.branchName || '',
                            assignedArea: result.areaZone,
                            lat: result.riderLocation.lat,
                            lng: result.riderLocation.lng,
                            source: 'Rider Live GPS',
                            updatedAt: result.riderLocation.updatedAt,
                            liveTrackingEnabled: result.riderLocation.liveTrackingEnabled,
                          },
                        ]
                      : []
                  }
                  selectedParcelId={result.deliveryOrderId}
                  routeOrigin={
                    result.riderLocation && result.customerLocation
                      ? { lat: result.riderLocation.lat, lng: result.riderLocation.lng }
                      : null
                  }
                  routeDestination={
                    result.riderLocation && result.customerLocation
                      ? { lat: result.customerLocation.lat, lng: result.customerLocation.lng }
                      : null
                  }
                />
              )}
            </div>

            <div>
              <h2 className="text-sm font-semibold text-cyan-300 mb-3">
                Verified Shipment Timeline
              </h2>
              <div className="space-y-3">
                {result.timeline.map((step, idx) => (
                  <div key={`${step.timestamp}-${idx}`} className="flex items-start gap-3">
                    <div className="mt-0.5 flex flex-col items-center">
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      {idx < result.timeline.length - 1 && (
                        <div className="w-0.5 h-8 bg-cyan-500/30 my-1" />
                      )}
                    </div>
                    <div className="flex-1 rounded-xl bg-[#05112E]/80 border border-cyan-500/15 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">{step.status}</span>
                        <span className="text-xs font-mono text-cyan-300 tabular-nums">
                          {formatDateTimeBD(step.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300">{step.remarks}</p>
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-400">
                        <MapPin className="h-3 w-3 text-cyan-400" />
                        <span>{step.location}</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2 text-xs text-slate-400">
              <ShieldCheck className="h-4 w-4 text-cyan-400 shrink-0" />
              <span>
                Customer Privacy Shield Active: Internal wholesale pricing, supplier records, and other customer orders are redacted.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
