'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Bike,
  Crosshair,
  ExternalLink,
  MapPin,
  Navigation,
  Radio,
  Route as RouteIcon,
} from 'lucide-react';
import { DeliveryOrder, Rider } from '@/lib/types';
import { formatDateTimeBD } from '@/lib/i18n';
import { buildGoogleMapsNavigateUrl, buildGoogleMapsPinUrl } from '@/lib/location-utils';
import { emitMapsQuotaExceeded, isMapsQuotaError } from '@/lib/maps-client';

export interface ParcelPinItem {
  id: string;
  deliveryOrderId: string;
  customerName: string;
  customerMobile?: string;
  deliveryAddress?: string;
  areaZone: string;
  status: string;
  lat: number;
  lng: number;
  accuracyMeters?: number;
  source: string;
  sharedAt: string;
  liveSharingEnabled?: boolean;
  isDelayed?: boolean;
}

export interface RiderPinItem {
  id: string;
  employeeId: string;
  name: string;
  mobile: string;
  whatsappNumber?: string;
  vehicleType: string;
  vehicleNumber: string;
  branchName: string;
  assignedArea: string;
  lat: number;
  lng: number;
  accuracyMeters?: number;
  speedKmh?: number;
  source: string;
  updatedAt: string;
  liveTrackingEnabled: boolean;
}

interface CustomerLiveLocationMapProps {
  apiKey: string;
  parcels: ParcelPinItem[];
  riders?: RiderPinItem[];
  selectedParcelId?: string;
  selectedRiderId?: string;
  onSelectParcel?: (id: string) => void;
  onSelectRider?: (id: string) => void;
  allowMapClickPin?: boolean;
  onMapClickCoordinates?: (coords: { lat: number; lng: number }) => void;
  routeOrigin?: { lat: number; lng: number } | null;
  routeDestination?: { lat: number; lng: number } | null;
  heightClass?: string;
  defaultCenter?: { lat: number; lng: number };
  defaultZoom?: number;
}

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

function RouteOverlay({
  origin,
  destination,
  onRouteInfo,
}: {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  onRouteInfo?: (info: { distanceKm: string; durationMin: string } | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ComputeRoutesPromise;
  } | null>(null);
  const onRouteInfoRef = useRef(onRouteInfo);
  useEffect(() => {
    onRouteInfoRef.current = onRouteInfo;
  }, [onRouteInfo]);

  const originLat = origin.lat;
  const originLng = origin.lng;
  const destLat = destination.lat;
  const destLng = destination.lng;

  useEffect(() => {
    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${originLat},${originLng}->${destLat},${destLng}:DRIVING`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) {
          onRouteInfoRef.current?.(null);
          return;
        }

        const route = routes[0];
        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#00D4FF',
            strokeOpacity: 0.92,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (route.viewport) {
          map.fitBounds(route.viewport);
        }

        const distMeters = Number(route.distanceMeters || 0);
        const durMs = Number(route.durationMillis || 0);
        onRouteInfoRef.current?.({
          distanceKm: distMeters > 0 ? `${(distMeters / 1000).toFixed(1)} km` : '—',
          durationMin: durMs > 0 ? `${Math.max(1, Math.round(durMs / 60000))} min` : '—',
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (isMapsQuotaError(err)) {
          emitMapsQuotaExceeded();
        }
        onRouteInfoRef.current?.(null);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function getPinPalette(item: ParcelPinItem): {
  background: string;
  borderColor: string;
  glyphColor: string;
} {
  if (item.status === 'Delivered') {
    return { background: '#10B981', borderColor: '#065F46', glyphColor: '#FFFFFF' };
  }
  if (item.isDelayed || item.status === 'Delivery Failed' || item.status.includes('Return')) {
    return { background: '#F43F5E', borderColor: '#9F1239', glyphColor: '#FFFFFF' };
  }
  if (item.liveSharingEnabled) {
    return { background: '#06B6D4', borderColor: '#0E7490', glyphColor: '#030A1C' };
  }
  return { background: '#2563EB', borderColor: '#1E40AF', glyphColor: '#FFFFFF' };
}

function ParcelAdvancedMarker({
  parcel,
  isSelected,
  isOpen,
  onSelect,
  onClose,
}: {
  parcel: ParcelPinItem;
  isSelected: boolean;
  isOpen: boolean;
  onSelect: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const palette = getPinPalette(parcel);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: parcel.lat, lng: parcel.lng }}
        title={`${parcel.deliveryOrderId} · ${parcel.customerName}`}
        zIndex={isSelected ? 200 : parcel.liveSharingEnabled ? 120 : 80}
        onClick={onSelect}
      >
        <Pin
          background={palette.background}
          borderColor={isSelected ? '#FACC15' : palette.borderColor}
          glyphColor={palette.glyphColor}
          scale={isSelected ? 1.25 : 1.0}
        />
      </AdvancedMarker>

      {isOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onClose}>
          <div className="p-1 text-slate-900 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-bold text-slate-950">
                {parcel.deliveryOrderId}
              </span>
              <span className="px-2 py-0.5 rounded bg-cyan-100 text-cyan-900 font-semibold text-[10px]">
                {parcel.status}
              </span>
            </div>
            <p className="font-semibold text-slate-900">{parcel.customerName}</p>
            {parcel.deliveryAddress && (
              <p className="text-[11px] text-slate-600">{parcel.deliveryAddress}</p>
            )}
            <p className="font-mono text-[11px] text-slate-700">
              {parcel.lat.toFixed(5)}, {parcel.lng.toFixed(5)}
              {parcel.accuracyMeters ? ` (±${parcel.accuracyMeters}m)` : ''}
            </p>
            <p className="text-[10px] text-slate-500">
              {parcel.source} · {formatDateTimeBD(parcel.sharedAt)}
            </p>
            <div className="pt-1 flex items-center gap-2">
              <a
                href={buildGoogleMapsNavigateUrl(parcel.lat, parcel.lng)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 text-white font-semibold text-[11px]"
              >
                <Navigation className="h-3 w-3" />
                <span>Navigate</span>
              </a>
              {parcel.customerMobile && (
                <a
                  href={`tel:${parcel.customerMobile}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-200 text-slate-800 font-semibold text-[11px]"
                >
                  Call
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function RiderAdvancedMarker({
  rider,
  isSelected,
  isOpen,
  onSelect,
  onClose,
}: {
  rider: RiderPinItem;
  isSelected: boolean;
  isOpen: boolean;
  onSelect: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: rider.lat, lng: rider.lng }}
        title={`Rider: ${rider.name} (${rider.vehicleType})`}
        zIndex={isSelected ? 240 : 180}
        onClick={onSelect}
      >
        <Pin
          background={rider.liveTrackingEnabled ? '#F59E0B' : '#D97706'}
          borderColor={isSelected ? '#FFFFFF' : '#78350F'}
          glyphColor="#030A1C"
          glyphText="R"
          scale={isSelected ? 1.3 : 1.1}
        />
      </AdvancedMarker>

      {isOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onClose}>
          <div className="p-1 text-slate-900 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-950">{rider.name}</span>
              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold text-[10px]">
                {rider.liveTrackingEnabled ? 'LIVE RIDER' : 'RIDER PIN'}
              </span>
            </div>
            <p className="text-[11px] text-slate-700 font-mono">
              {rider.employeeId} · {rider.vehicleType} ({rider.vehicleNumber})
            </p>
            <p className="text-[11px] text-slate-600">
              {rider.branchName} · {rider.assignedArea}
            </p>
            <p className="font-mono text-[11px] text-slate-700">
              {rider.lat.toFixed(5)}, {rider.lng.toFixed(5)}
              {rider.accuracyMeters ? ` (±${rider.accuracyMeters}m)` : ''}
              {rider.speedKmh !== undefined ? ` · ${rider.speedKmh} km/h` : ''}
            </p>
            <p className="text-[10px] text-slate-500">
              Updated: {formatDateTimeBD(rider.updatedAt)}
            </p>
            <div className="pt-1 flex items-center gap-2">
              <a
                href={buildGoogleMapsPinUrl(rider.lat, rider.lng)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 text-white font-semibold text-[11px]"
              >
                <MapPin className="h-3 w-3" />
                <span>View Map</span>
              </a>
              {rider.mobile && (
                <a
                  href={`tel:${rider.mobile}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-200 text-slate-800 font-semibold text-[11px]"
                >
                  Call
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function AutoFitBounds({
  parcels,
  riders,
}: {
  parcels: ParcelPinItem[];
  riders: RiderPinItem[];
}) {
  const map = useMap();
  const lastSignatureRef = useRef('');

  const allPoints = useMemo(
    () => [
      ...parcels.map((p) => ({ key: `p:${p.id}`, lat: p.lat, lng: p.lng })),
      ...riders.map((r) => ({ key: `r:${r.id}`, lat: r.lat, lng: r.lng })),
    ],
    [parcels, riders]
  );

  const sig = allPoints
    .map((pt) => `${pt.key}:${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`)
    .join('|');

  useEffect(() => {
    if (!map || allPoints.length === 0 || sig === lastSignatureRef.current) return;
    lastSignatureRef.current = sig;

    if (allPoints.length === 1) {
      map.panTo({ lat: allPoints[0].lat, lng: allPoints[0].lng });
      map.setZoom(15);
      return;
    }

    if (typeof google !== 'undefined' && google.maps?.LatLngBounds) {
      const bounds = new google.maps.LatLngBounds();
      allPoints.forEach((pt) => bounds.extend({ lat: pt.lat, lng: pt.lng }));
      map.fitBounds(bounds, 48);
    }
  }, [map, allPoints, sig]);

  return null;
}

export function ordersToPinItems(orders: DeliveryOrder[]): ParcelPinItem[] {
  return orders
    .filter((o) => Boolean(o.customerLocation))
    .map((o) => ({
      id: o.id,
      deliveryOrderId: o.deliveryOrderId,
      customerName: o.customerName,
      customerMobile: o.customerMobile,
      deliveryAddress: o.deliveryAddress,
      areaZone: o.areaZone,
      status: o.status,
      lat: o.customerLocation!.lat,
      lng: o.customerLocation!.lng,
      accuracyMeters: o.customerLocation!.accuracyMeters,
      source: o.customerLocation!.source,
      sharedAt: o.customerLocation!.sharedAt,
      liveSharingEnabled: o.customerLocation!.liveSharingEnabled,
      isDelayed: o.isDelayed,
    }));
}

export function ridersToPinItems(riders: Rider[]): RiderPinItem[] {
  return riders
    .filter((r) => Boolean(r.currentLocation))
    .map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      name: r.name,
      mobile: r.mobile,
      whatsappNumber: r.whatsappNumber,
      vehicleType: r.vehicleType,
      vehicleNumber: r.vehicleNumber,
      branchName: r.branchName,
      assignedArea: r.assignedArea,
      lat: r.currentLocation!.lat,
      lng: r.currentLocation!.lng,
      accuracyMeters: r.currentLocation!.accuracyMeters,
      speedKmh: r.currentLocation!.speedKmh,
      source: r.currentLocation!.source,
      updatedAt: r.currentLocation!.updatedAt,
      liveTrackingEnabled: r.currentLocation!.liveTrackingEnabled,
    }));
}

export function CustomerLiveLocationMap({
  apiKey,
  parcels,
  riders = [],
  selectedParcelId,
  selectedRiderId,
  onSelectParcel,
  onSelectRider,
  allowMapClickPin = false,
  onMapClickCoordinates,
  routeOrigin,
  routeDestination,
  heightClass = 'h-[340px] sm:h-[400px]',
  defaultCenter,
  defaultZoom = 12,
}: CustomerLiveLocationMapProps) {
  const [openInfoId, setOpenInfoId] = useState<string | null>(
    selectedParcelId ? `parcel:${selectedParcelId}` : selectedRiderId ? `rider:${selectedRiderId}` : null
  );
  const [routeStats, setRouteStats] = useState<{ distanceKm: string; durationMin: string } | null>(
    null
  );

  const initialCenter = useMemo(() => {
    if (defaultCenter) return defaultCenter;
    const focusedParcel = parcels.find((p) => p.id === selectedParcelId) || parcels[0];
    if (focusedParcel) return { lat: focusedParcel.lat, lng: focusedParcel.lng };
    const focusedRider = riders.find((r) => r.id === selectedRiderId) || riders[0];
    if (focusedRider) return { lat: focusedRider.lat, lng: focusedRider.lng };
    return { lat: 23.8103, lng: 90.4125 };
  }, [defaultCenter, parcels, riders, selectedParcelId, selectedRiderId]);

  if (!apiKey) {
    const hasAny = parcels.length > 0 || riders.length > 0;
    return (
      <div
        className={`w-full ${heightClass} rounded-2xl bg-[#040E28] border border-cyan-500/30 p-4 flex flex-col justify-between`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-cyan-300 text-xs font-semibold">
            <Radio className="h-4 w-4 text-emerald-400" />
            <span>
              Live GPS Telemetry ({parcels.length} Parcel Pins · {riders.length} Rider Pins)
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-400">GPS Telemetry Mode</span>
        </div>

        {!hasAny ? (
          <div className="my-auto text-center space-y-1.5 px-4">
            <Crosshair className="h-8 w-8 text-cyan-400 mx-auto" />
            <p className="text-sm font-semibold text-white">No live GPS coordinates captured yet</p>
            <p className="text-xs text-slate-400">
              Capture live GPS on any Rider or Parcel to monitor exact real-time coordinates.
            </p>
          </div>
        ) : (
          <div className="space-y-2 overflow-y-auto my-2 pr-1">
            {riders.map((r) => (
              <div
                key={`rider-${r.id}`}
                className="rounded-xl bg-[#030A1C]/90 border border-amber-500/35 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-mono font-bold text-amber-300 flex items-center gap-1.5">
                    <Bike className="h-3.5 w-3.5" />
                    <span>
                      RIDER: {r.name} ({r.vehicleType})
                    </span>
                  </p>
                  <p className="text-cyan-300 font-mono text-[11px]">
                    {r.lat.toFixed(5)}, {r.lng.toFixed(5)} · {formatDateTimeBD(r.updatedAt)}
                  </p>
                </div>
                <a
                  href={buildGoogleMapsPinUrl(r.lat, r.lng)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600/25 border border-amber-400/40 text-amber-200 hover:text-white"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Track Rider</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ))}
            {parcels.map((p) => (
              <div
                key={p.id}
                className="rounded-xl bg-[#030A1C]/90 border border-cyan-500/20 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-mono font-bold text-white">
                    {p.deliveryOrderId} · {p.customerName}
                  </p>
                  <p className="text-cyan-300 font-mono text-[11px]">
                    {p.lat.toFixed(5)}, {p.lng.toFixed(5)} · {p.source}
                  </p>
                </div>
                <a
                  href={buildGoogleMapsNavigateUrl(p.lat, p.lng)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600/30 border border-blue-400/40 text-cyan-200 hover:text-white"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>Open Google Maps</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ))}
          </div>
        )}

        <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
          <span>
            Interactive embedded map activates automatically when connected with Google Maps API key.
          </span>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border border-cyan-500/35 bg-[#040E28]`}
      >
        <APIProvider apiKey={apiKey} libraries={['marker', 'routes']} region="BD">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={initialCenter}
            defaultZoom={defaultZoom}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={(ev) => {
              if (!allowMapClickPin || !onMapClickCoordinates) return;
              const latLng = ev.detail.latLng;
              if (latLng) {
                onMapClickCoordinates({
                  lat: Number(latLng.lat.toFixed(6)),
                  lng: Number(latLng.lng.toFixed(6)),
                });
              }
            }}
          >
            <AutoFitBounds parcels={parcels} riders={riders} />

            {parcels.map((parcel) => (
              <ParcelAdvancedMarker
                key={`parcel-${parcel.id}`}
                parcel={parcel}
                isSelected={parcel.id === selectedParcelId}
                isOpen={openInfoId === `parcel:${parcel.id}`}
                onSelect={() => {
                  setOpenInfoId(`parcel:${parcel.id}`);
                  onSelectParcel?.(parcel.id);
                }}
                onClose={() => setOpenInfoId(null)}
              />
            ))}

            {riders.map((rider) => (
              <RiderAdvancedMarker
                key={`rider-${rider.id}`}
                rider={rider}
                isSelected={rider.id === selectedRiderId}
                isOpen={openInfoId === `rider:${rider.id}`}
                onSelect={() => {
                  setOpenInfoId(`rider:${rider.id}`);
                  onSelectRider?.(rider.id);
                }}
                onClose={() => setOpenInfoId(null)}
              />
            ))}

            {routeOrigin && routeDestination && (
              <RouteOverlay
                origin={routeOrigin}
                destination={routeDestination}
                onRouteInfo={setRouteStats}
              />
            )}
          </GoogleMap>
        </APIProvider>

        {allowMapClickPin && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-lg bg-[#030A1C]/90 border border-cyan-400/40 text-[11px] text-cyan-200 backdrop-blur">
            Tap anywhere on map to pin Live Location
          </div>
        )}

        {riders.length > 0 && (
          <div className="pointer-events-none absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#030A1C]/90 border border-amber-400/40 text-[11px] text-amber-200 backdrop-blur">
            <Bike className="h-3.5 w-3.5 text-amber-400" />
            <span>{riders.length} Rider Live</span>
          </div>
        )}

        {routeStats && (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#030A1C]/90 border border-emerald-400/40 text-xs text-emerald-200 backdrop-blur">
            <RouteIcon className="h-3.5 w-3.5 text-cyan-400" />
            <span className="font-mono font-semibold">
              {routeStats.distanceKm} · {routeStats.durationMin}
            </span>
          </div>
        )}

        {parcels.length === 1 && riders.length === 0 && (
          <a
            href={buildGoogleMapsPinUrl(parcels[0].lat, parcels[0].lng)}
            target="_blank"
            rel="noreferrer"
            className="absolute bottom-2.5 right-2.5 z-10 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#030A1C]/90 border border-cyan-400/40 text-[11px] text-cyan-200 hover:text-white"
          >
            <ExternalLink className="h-3 w-3" />
            <span>Open Maps</span>
          </a>
        )}
      </div>
    </div>
  );
}
