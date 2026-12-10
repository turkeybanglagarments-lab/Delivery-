'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  Filter,
  Globe,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  Branch,
  CourierCompany,
  CustomerLocation,
  DeliveryOrder,
  Language,
  Rider,
  UserAccount,
} from '@/lib/types';
import { ParcelBoxIcon } from './BrandLogo';
import {
  CustomerLiveLocationMap,
  ordersToPinItems,
  ridersToPinItems,
} from './CustomerLiveLocationMap';
import { formatBDT, formatDateTimeBD, t } from '@/lib/i18n';
import { hasModuleAccess } from '@/lib/permissions';
import { buildGoogleMapsNavigateUrl } from '@/lib/location-utils';
import { geocodeAddressViaProxy, requestBrowserGps } from '@/lib/maps-client';

interface OrdersViewProps {
  lang: Language;
  user: UserAccount;
  accessToken: string;
  mapsApiKey: string;
  orders: DeliveryOrder[];
  branches: Branch[];
  couriers: CourierCompany[];
  riders: Rider[];
  showCreateModal: boolean;
  onToggleCreateModal: (v: boolean) => void;
  onSelectOrder: (order: DeliveryOrder) => void;
  onCompleteOrder?: (order: DeliveryOrder) => void;
  onOrderCreated: (order: DeliveryOrder) => void;
  onOrderUpdated: (order: DeliveryOrder) => void;
}

const FILTER_TABS = [
  'All',
  'Pending',
  'Confirmed',
  'Assigned',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Failed',
  'Returns',
] as const;

function getStatusBadgeStyle(status: string): string {
  switch (status) {
    case 'Delivered':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40';
    case 'Out for Delivery':
      return 'bg-green-500/25 text-green-300 border-green-400/40';
    case 'In Transit':
    case 'Picked Up':
      return 'bg-blue-500/25 text-blue-300 border-blue-400/40';
    case 'Assigned':
      return 'bg-teal-500/25 text-teal-300 border-teal-400/40';
    case 'Delivery Failed':
    case 'Cancelled':
      return 'bg-rose-500/25 text-rose-300 border-rose-400/40';
    case 'Return Initiated':
    case 'Return In Transit':
    case 'Returned to Branch':
      return 'bg-amber-500/25 text-amber-300 border-amber-400/40';
    default:
      return 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35';
  }
}

export function OrdersView({
  lang,
  user,
  accessToken,
  mapsApiKey,
  orders,
  branches,
  couriers,
  riders,
  showCreateModal,
  onToggleCreateModal,
  onSelectOrder,
  onCompleteOrder,
  onOrderCreated,
  onOrderUpdated,
}: OrdersViewProps) {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<(typeof FILTER_TABS)[number]>('All');
  const [branchFilter, setBranchFilter] = useState('all');
  const [courierFilter, setCourierFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'amount'>('newest');

  // Create order form state
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [areaZone, setAreaZone] = useState('Mirpur · Dhaka Metro');
  const [branchId, setBranchId] = useState(branches[0]?.id || 'br-dhaka');
  const [productName, setProductName] = useState('');
  const [productCode, setProductCode] = useState('TBG-GAR-01');
  const [quantity, setQuantity] = useState('20');
  const [orderAmount, setOrderAmount] = useState('2500');
  const [paidAmount, setPaidAmount] = useState('0');
  const [deliveryCharge, setDeliveryCharge] = useState('80');
  const [deliveryMethod, setDeliveryMethod] = useState<'Own Rider' | 'Courier'>('Own Rider');
  const [riderId, setRiderId] = useState(riders[0]?.id || '');
  const [courierId, setCourierId] = useState(couriers[0]?.id || '');
  const [remarks, setRemarks] = useState('');
  const [newCustomerLocation, setNewCustomerLocation] = useState<CustomerLocation | null>(null);
  const [locatingNewOrder, setLocatingNewOrder] = useState(false);
  const [showAllParcelsMap, setShowAllParcelsMap] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [bulkLocating, setBulkLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (activeTab === 'Pending') {
          if (!['New', 'Confirmed', 'Preparing', 'Packed'].includes(o.status)) return false;
        } else if (activeTab === 'Confirmed') {
          if (o.status !== 'Confirmed') return false;
        } else if (activeTab === 'Assigned') {
          if (o.status !== 'Assigned') return false;
        } else if (activeTab === 'In Transit') {
          if (!['Picked Up', 'In Transit'].includes(o.status)) return false;
        } else if (activeTab === 'Out for Delivery') {
          if (o.status !== 'Out for Delivery') return false;
        } else if (activeTab === 'Delivered') {
          if (o.status !== 'Delivered') return false;
        } else if (activeTab === 'Failed') {
          if (o.status !== 'Delivery Failed') return false;
        } else if (activeTab === 'Returns') {
          if (!o.status.includes('Return')) return false;
        }

        if (branchFilter !== 'all' && o.branchId !== branchFilter) return false;
        if (courierFilter !== 'all' && o.courierId !== courierFilter) return false;

        if (!q) return true;
        return (
          o.deliveryOrderId.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerMobile.toLowerCase().includes(q) ||
          o.trackingNumber.toLowerCase().includes(q) ||
          o.salesInvoiceNumber.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'amount') return b.orderAmount - a.orderAmount;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [orders, search, activeTab, branchFilter, courierFilter, sortBy]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          customerName,
          customerMobile,
          deliveryAddress,
          areaZone,
          branchId: branchId || branches[0]?.id || 'br-dhaka',
          productName,
          productCode,
          quantity: Number(quantity) || 1,
          orderAmount: Number(orderAmount) || 0,
          paidAmount: Number(paidAmount) || 0,
          deliveryCharge: Number(deliveryCharge) || 80,
          deliveryMethod,
          riderId: deliveryMethod === 'Own Rider' ? riderId : undefined,
          courierId: deliveryMethod === 'Courier' ? courierId || undefined : undefined,
          customerLocation: newCustomerLocation || undefined,
          remarks,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Could not create order');
      } else {
        onOrderCreated(data.order);
        onToggleCreateModal(false);
        setCustomerName('');
        setCustomerMobile('');
        setDeliveryAddress('');
        setProductName('');
        setRemarks('');
        setNewCustomerLocation(null);
      }
    } catch {
      setFormError('Network error creating delivery order.');
    } finally {
      setSubmitting(false);
    }
  };

  const saveParcelLocation = async (
    orderId: string,
    payload: {
      lat: number;
      lng: number;
      accuracyMeters?: number;
      source: CustomerLocation['source'];
    }
  ) => {
    const res = await fetch(`/api/orders/${orderId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        action: 'update_customer_location',
        lat: payload.lat,
        lng: payload.lng,
        accuracyMeters: payload.accuracyMeters,
        source: payload.source,
        liveSharingEnabled: payload.source === 'Customer Live GPS',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to save customer live location.');
    }
    onOrderUpdated(data.order);
  };

  const handlePinParcelLiveGps = async (order: DeliveryOrder) => {
    setLocationNotice('');
    setBusyOrderId(order.id);
    try {
      const gps = await requestBrowserGps();
      await saveParcelLocation(order.id, {
        ...gps,
        source: user.role === 'Delivery Person' ? 'Courier/Rider Pin' : 'Customer Live GPS',
      });
      setLocationNotice(`Live GPS saved for ${order.deliveryOrderId}.`);
    } catch (err) {
      setLocationNotice(err instanceof Error ? err.message : 'Unable to capture live GPS.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleLocateParcelByAddress = async (order: DeliveryOrder) => {
    setLocationNotice('');
    setBusyOrderId(order.id);
    try {
      const geo = await geocodeAddressViaProxy(
        `${order.deliveryAddress}, ${order.areaZone}, Bangladesh`,
        accessToken
      );
      await saveParcelLocation(order.id, {
        lat: geo.lat,
        lng: geo.lng,
        source: 'Address Geocode',
      });
      setLocationNotice(`Google Maps located ${order.deliveryOrderId}.`);
    } catch (err) {
      setLocationNotice(err instanceof Error ? err.message : 'Could not locate parcel address.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleLocateAllFiltered = async () => {
    const missing = filtered.filter((o) => !o.customerLocation);
    if (missing.length === 0) {
      setLocationNotice('All displayed parcels already have customer locations pinned.');
      return;
    }
    setBulkLocating(true);
    setLocationNotice('');
    let located = 0;
    let lastErr = '';
    for (const ord of missing) {
      try {
        const geo = await geocodeAddressViaProxy(
          `${ord.deliveryAddress}, ${ord.areaZone}, Bangladesh`,
          accessToken
        );
        await saveParcelLocation(ord.id, {
          lat: geo.lat,
          lng: geo.lng,
          source: 'Address Geocode',
        });
        located += 1;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : 'Locate failed';
        if (lastErr.toLowerCase().includes('quota')) break;
      }
    }
    setBulkLocating(false);
    setLocationNotice(
      located > 0
        ? `Pinned live map coordinates for ${located} parcel(s).`
        : lastErr || 'Could not auto-locate parcels. Try capturing Live GPS on a parcel.'
    );
  };

  const canCreate = hasModuleAccess(user.role, 'create_order');

  return (
    <div className="space-y-4 relative pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            {t(lang, 'deliveryOrders')}
          </h1>
          <p className="text-xs text-slate-400">
            Showing {filtered.length} of {orders.length} delivery orders
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAllParcelsMap((v) => !v)}
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl holo-panel text-xs font-semibold text-cyan-300 hover:text-white"
          >
            <Globe className="h-4 w-4" />
            <span>{showAllParcelsMap ? 'Hide Live Map' : 'All Parcels Live Map'}</span>
          </button>

          {mapsApiKey && (
            <button
              type="button"
              disabled={bulkLocating}
              onClick={handleLocateAllFiltered}
              className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl holo-panel text-xs font-semibold text-emerald-300 hover:text-white disabled:opacity-50"
            >
              {bulkLocating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MapPin className="h-4 w-4" />
              )}
              <span>{bulkLocating ? 'Locating...' : 'Locate All Parcels'}</span>
            </button>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={() => onToggleCreateModal(true)}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20"
            >
              <Plus className="h-4 w-4" />
              <span>{t(lang, 'newOrder')}</span>
            </button>
          )}
        </div>
      </div>

      {locationNotice && (
        <div className="rounded-xl bg-cyan-950/60 border border-cyan-400/40 px-3.5 py-2 text-xs text-cyan-200 flex items-center justify-between gap-2">
          <span>{locationNotice}</span>
          <button type="button" onClick={() => setLocationNotice('')}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {showAllParcelsMap && (
        <div className="holo-card-elevated rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
              <MapPin className="h-4 w-4" />
              <span>
                Customer Live Locations Across All Parcels (
                {filtered.filter((o) => Boolean(o.customerLocation)).length}/{filtered.length} pinned)
              </span>
            </span>
            <span className="text-[11px] text-slate-400">
              Tap any marker to inspect customer & navigate
            </span>
          </div>
          <CustomerLiveLocationMap
            apiKey={mapsApiKey}
            parcels={ordersToPinItems(filtered)}
            riders={ridersToPinItems(riders)}
            heightClass="h-[260px] sm:h-[320px]"
            onSelectParcel={(id) => {
              const found = filtered.find((o) => o.id === id);
              if (found) onSelectOrder(found);
            }}
          />
        </div>
      )}

      {/* Search Bar & Filters matching reference image */}
      <div className="holo-panel rounded-2xl p-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'searchOrder')}
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white/95 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              aria-label="Filter by Branch"
              className="min-h-[44px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-slate-200"
            >
              <option value="all">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <select
              value={courierFilter}
              onChange={(e) => setCourierFilter(e.target.value)}
              aria-label="Filter by Courier"
              className="min-h-[44px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-slate-200"
            >
              <option value="all">All Couriers</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSortBy(sortBy === 'newest' ? 'amount' : 'newest')}
              className="min-h-[44px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-cyan-300 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Filter className="h-3.5 w-3.5" />
              <span>{sortBy === 'newest' ? 'Latest' : 'Amount'}</span>
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`min-h-[34px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white'
                  : 'text-slate-300 hover:text-white bg-[#040E28]/70'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Delivery Orders Cards matching Reference Image */}
      {filtered.length === 0 ? (
        <div className="holo-panel rounded-2xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-white">No matching delivery orders</p>
          <p className="text-xs text-slate-400">
            Adjust search or filter criteria, or create a new delivery order.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filtered.map((order) => (
            <div
              key={order.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectOrder(order)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectOrder(order);
                }
              }}
              className="holo-card-elevated rounded-2xl p-4 text-left hover:border-cyan-400/60 transition-all flex flex-col gap-3 cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <div className="shrink-0">
                  <ParcelBoxIcon size={46} />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-white truncate">
                      {order.deliveryOrderId}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${getStatusBadgeStyle(
                        order.status
                      )}`}
                    >
                      {order.status}
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-slate-200 truncate">
                    Customer: {order.customerName}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {order.productName} · {order.courierName}
                  </p>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-extrabold text-white tabular-nums">
                      {formatBDT(order.orderAmount)}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                      {formatDateTimeBD(order.createdAt)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Customer Live Location Strip on Every Parcel */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="rounded-xl bg-[#040E28]/90 border border-cyan-500/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              >
                {order.customerLocation ? (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                      <span className="font-mono text-emerald-300 truncate">
                        Live: {order.customerLocation.lat.toFixed(4)}, {order.customerLocation.lng.toFixed(4)}
                      </span>
                      <span className="text-slate-400 hidden sm:inline">
                        ({order.customerLocation.source})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={buildGoogleMapsNavigateUrl(
                          order.customerLocation.lat,
                          order.customerLocation.lng
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-600/30 border border-blue-400/40 text-cyan-200 hover:text-white"
                      >
                        <Navigation className="h-3 w-3" />
                        <span>Navigate</span>
                      </a>
                      <button
                        type="button"
                        disabled={busyOrderId === order.id}
                        onClick={() => handlePinParcelLiveGps(order)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 border border-cyan-500/30 text-cyan-200 hover:text-white"
                      >
                        <Crosshair className="h-3 w-3" />
                        <span>{busyOrderId === order.id ? '...' : 'GPS'}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="text-slate-400 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <span>Customer Live Location not pinned</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyOrderId === order.id}
                        onClick={() => handlePinParcelLiveGps(order)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:text-white"
                      >
                        <Crosshair className="h-3 w-3" />
                        <span>{busyOrderId === order.id ? 'Saving...' : 'Live GPS'}</span>
                      </button>
                      {mapsApiKey && (
                        <button
                          type="button"
                          disabled={busyOrderId === order.id}
                          onClick={() => handleLocateParcelByAddress(order)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-600/25 border border-blue-400/40 text-blue-200 hover:text-white"
                        >
                          <MapPin className="h-3 w-3" />
                          <span>Locate</span>
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Quick Delivery Completion (Done -> Proof Image -> Company WhatsApp) */}
              {hasModuleAccess(user.role, 'proof') && onCompleteOrder && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center justify-between gap-2 pt-0.5"
                >
                  <span className="text-[11px] text-slate-400 truncate">
                    {order.riderName ? `Rider: ${order.riderName}` : order.courierName}
                  </span>
                  {order.status === 'Delivered' ? (
                    <button
                      type="button"
                      onClick={() => onCompleteOrder(order)}
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Done ✓ · WhatsApp</span>
                    </button>
                  ) : order.status !== 'Cancelled' ? (
                    <button
                      type="button"
                      onClick={() => onCompleteOrder(order)}
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-500 text-[11px] font-bold text-white shadow-md shadow-emerald-500/20 hover:brightness-110"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Done</span>
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Floating + FAB */}
      {canCreate && (
        <button
          type="button"
          onClick={() => onToggleCreateModal(true)}
          aria-label="New Delivery Order"
          className="fixed bottom-24 right-5 lg:bottom-8 lg:right-8 z-30 h-14 w-14 rounded-full bg-gradient-to-br from-blue-500 to-cyan-400 text-white shadow-xl shadow-cyan-500/35 flex items-center justify-center hover:scale-105 transition-transform"
        >
          <Plus className="h-7 w-7" />
        </button>
      )}

      {/* Create Order Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateOrder}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto holo-card-elevated rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20">
              <h2 className="font-display text-lg font-bold text-white">
                {t(lang, 'newOrder')}
              </h2>
              <button
                type="button"
                onClick={() => onToggleCreateModal(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Customer Name *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Customer Mobile *</label>
                <input
                  type="text"
                  required
                  value={customerMobile}
                  onChange={(e) => setCustomerMobile(e.target.value)}
                  placeholder="017XX-XXXXXX"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-300 mb-1">Delivery Address *</label>
                <input
                  type="text"
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Area / Zone</label>
                <input
                  type="text"
                  value={areaZone}
                  onChange={(e) => setAreaZone(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Branch</label>
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Product Name *</label>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="e.g. Export Polo Shirt Box"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Product Code & Qty</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={productCode}
                    onChange={(e) => setProductCode(e.target.value)}
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-20 min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Order Amount (৳)</label>
                <input
                  type="number"
                  min={0}
                  value={orderAmount}
                  onChange={(e) => setOrderAmount(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Paid / Delivery Charge (৳)</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder="Paid"
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    value={deliveryCharge}
                    onChange={(e) => setDeliveryCharge(e.target.value)}
                    placeholder="Charge"
                    className="w-24 min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Delivery Method</label>
                <select
                  value={deliveryMethod}
                  onChange={(e) => setDeliveryMethod(e.target.value as 'Own Rider' | 'Courier')}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                >
                  <option value="Own Rider">Own Rider</option>
                  <option value="Courier">External Courier</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  {deliveryMethod === 'Own Rider' ? 'Assign Rider' : 'Select Courier'}
                </label>
                {deliveryMethod === 'Own Rider' ? (
                  <select
                    value={riderId}
                    onChange={(e) => setRiderId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                  >
                    <option value="">Unassigned</option>
                    {riders.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.branchName})
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={courierId}
                    onChange={(e) => setCourierId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                  >
                    <option value="">
                      {couriers.length === 0
                        ? 'Direct Courier / Custom'
                        : 'Direct Dispatch (Default)'}
                    </option>
                    {couriers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-300 mb-1">Remarks</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
                />
              </div>

              <div className="sm:col-span-2 rounded-2xl bg-[#040E28]/80 border border-cyan-500/25 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                    <MapPin className="h-4 w-4" />
                    <span>Customer Live Location (Optional GPS / Map Pin)</span>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={locatingNewOrder}
                      onClick={async () => {
                        setFormError('');
                        setLocatingNewOrder(true);
                        try {
                          const gps = await requestBrowserGps();
                          setNewCustomerLocation({
                            lat: gps.lat,
                            lng: gps.lng,
                            accuracyMeters: gps.accuracyMeters,
                            source: 'Customer Live GPS',
                            sharedAt: new Date().toISOString(),
                            liveSharingEnabled: true,
                          });
                        } catch (err) {
                          setFormError(
                            err instanceof Error ? err.message : 'Unable to capture live GPS.'
                          );
                        } finally {
                          setLocatingNewOrder(false);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-[11px] font-semibold text-cyan-200 hover:text-white inline-flex items-center gap-1"
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                      <span>Use Live GPS</span>
                    </button>
                    {mapsApiKey && deliveryAddress.trim().length > 3 && (
                      <button
                        type="button"
                        disabled={locatingNewOrder}
                        onClick={async () => {
                          setFormError('');
                          setLocatingNewOrder(true);
                          try {
                            const geo = await geocodeAddressViaProxy(
                              `${deliveryAddress}, ${areaZone}, Bangladesh`,
                              accessToken
                            );
                            setNewCustomerLocation({
                              lat: geo.lat,
                              lng: geo.lng,
                              source: 'Address Geocode',
                              sharedAt: new Date().toISOString(),
                              liveSharingEnabled: false,
                            });
                          } catch (err) {
                            setFormError(
                              err instanceof Error ? err.message : 'Could not locate address.'
                            );
                          } finally {
                            setLocatingNewOrder(false);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-600/25 border border-blue-400/40 text-[11px] font-semibold text-blue-200 hover:text-white inline-flex items-center gap-1"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        <span>Locate Address</span>
                      </button>
                    )}
                  </div>
                </div>

                {newCustomerLocation && (
                  <div className="flex items-center justify-between gap-2 text-xs font-mono text-emerald-300 bg-[#030A1C] rounded-lg px-3 py-1.5">
                    <span>
                      {newCustomerLocation.lat.toFixed(5)}, {newCustomerLocation.lng.toFixed(5)} (
                      {newCustomerLocation.source})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewCustomerLocation(null)}
                      className="text-rose-300 hover:text-white text-[11px]"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {mapsApiKey && (
                  <CustomerLiveLocationMap
                    apiKey={mapsApiKey}
                    allowMapClickPin
                    heightClass="h-[190px]"
                    parcels={
                      newCustomerLocation
                        ? [
                            {
                              id: 'new-order-pin',
                              deliveryOrderId: 'NEW PARCEL',
                              customerName: customerName || 'Customer',
                              areaZone,
                              status: 'New',
                              lat: newCustomerLocation.lat,
                              lng: newCustomerLocation.lng,
                              source: newCustomerLocation.source,
                              sharedAt: newCustomerLocation.sharedAt,
                              liveSharingEnabled: true,
                            },
                          ]
                        : []
                    }
                    onMapClickCoordinates={(coords) => {
                      setNewCustomerLocation({
                        lat: coords.lat,
                        lng: coords.lng,
                        source: 'Map Pin',
                        sharedAt: new Date().toISOString(),
                        liveSharingEnabled: false,
                      });
                    }}
                  />
                )}
              </div>
            </div>

            {formError && (
              <p className="text-xs text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => onToggleCreateModal(false)}
                className="min-h-[44px] px-5 rounded-xl holo-panel text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-6 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-bold text-white"
              >
                {submitting ? 'Creating...' : 'Create Order'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
