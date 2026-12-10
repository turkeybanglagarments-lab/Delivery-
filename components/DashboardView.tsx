'use client';

import React from 'react';
import {
  AlertTriangle,
  Banknote,
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  Truck,
  Users,
} from 'lucide-react';
import { HolographicGlobe } from './three/HolographicGlobe';
import {
  AppSettings,
  Branch,
  CodCollection,
  DeliveryOrder,
  Language,
  ReturnOrder,
  UserAccount,
} from '@/lib/types';
import { formatBDT, t } from '@/lib/i18n';
import { useClientAppVersionLabel } from '@/lib/app-version';

interface DashboardViewProps {
  lang: Language;
  user: UserAccount;
  branches: Branch[];
  selectedBranchId: string;
  onSelectBranch: (id: string) => void;
  orders: DeliveryOrder[];
  codCollections: CodCollection[];
  returns: ReturnOrder[];
  settings: AppSettings;
  onNavigateTab: (tab: string) => void;
  onOpenNewOrder: () => void;
}

export function DashboardView({
  lang,
  user,
  branches,
  selectedBranchId,
  onSelectBranch,
  orders,
  codCollections,
  returns,
  settings,
  onNavigateTab,
  onOpenNewOrder,
}: DashboardViewProps) {
  const versionLabel = useClientAppVersionLabel(settings.appVersion);
  const deliveredCount = orders.filter((o) => o.status === 'Delivered').length;
  const pendingCount = orders.filter((o) =>
    ['New', 'Confirmed', 'Preparing', 'Packed'].includes(o.status)
  ).length;
  const confirmedCount = orders.filter((o) => o.status === 'Confirmed').length;
  const assignedCount = orders.filter((o) => o.status === 'Assigned').length;
  const inTransitCount = orders.filter((o) =>
    ['Picked Up', 'In Transit'].includes(o.status)
  ).length;
  const outForDeliveryCount = orders.filter(
    (o) => o.status === 'Out for Delivery'
  ).length;
  const failedCount = orders.filter((o) => o.status === 'Delivery Failed').length;
  const delayedCount = orders.filter((o) => o.isDelayed).length;
  const returnCount = returns.length;

  const codCollectedTotal = codCollections.reduce(
    (sum, c) => sum + c.collectedAmount,
    0
  );
  const settlementPendingTotal = codCollections
    .filter((c) => c.status !== 'Settlement Verified')
    .reduce((sum, c) => sum + c.expectedSettlement, 0);

  const totalDeliveryDisplay = orders.length;
  const deliveredDisplay = deliveredCount;
  const pendingDisplay = pendingCount;
  const inTransitDisplay = inTransitCount + outForDeliveryCount;
  const returnsDisplay = returnCount;

  const primaryTiles = [
    {
      id: 'total',
      label: t(lang, 'totalDelivery'),
      value: String(totalDeliveryDisplay),
      icon: Truck,
      gradient: 'from-[#1D6BFF] via-[#1352D8] to-[#0A3194]',
      border: 'border-blue-400/40',
      onClick: () => onNavigateTab('orders'),
    },
    {
      id: 'delivered',
      label: t(lang, 'delivered'),
      value: String(deliveredDisplay),
      icon: CheckCircle2,
      gradient: 'from-[#14B87A] via-[#0B9762] to-[#066944]',
      border: 'border-emerald-400/40',
      onClick: () => onNavigateTab('orders'),
    },
    {
      id: 'pending',
      label: t(lang, 'pending'),
      value: String(pendingDisplay),
      icon: Clock,
      gradient: 'from-[#F98B1D] via-[#E5670B] to-[#B74105]',
      border: 'border-amber-400/40',
      onClick: () => onNavigateTab('orders'),
    },
    {
      id: 'transit',
      label: t(lang, 'inTransit'),
      value: String(inTransitDisplay),
      icon: Package,
      gradient: 'from-[#6E56F9] via-[#543CD9] to-[#3B26A8]',
      border: 'border-indigo-400/40',
      onClick: () => onNavigateTab('tracking'),
    },
    {
      id: 'returns',
      label: t(lang, 'returns'),
      value: String(returnsDisplay),
      icon: RotateCcw,
      gradient: 'from-[#10B5C9] via-[#0A8A9D] to-[#066070]',
      border: 'border-cyan-400/40',
      onClick: () => onNavigateTab('returns'),
    },
    {
      id: 'cod',
      label: t(lang, 'codCollection'),
      value: formatBDT(codCollectedTotal),
      icon: Banknote,
      gradient: 'from-[#F43F6E] via-[#D81B51] to-[#9E0D38]',
      border: 'border-rose-400/40',
      onClick: () => onNavigateTab('cod'),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top Greeting & Branch Selector Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-300">
            {t(lang, 'hello')},{' '}
            <span className="font-semibold text-white">{user.fullName}</span>
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <select
              value={selectedBranchId}
              onChange={(e) => onSelectBranch(e.target.value)}
              aria-label="Select Branch"
              className="bg-transparent text-xs font-medium text-cyan-300 focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-[#05112E] text-white">
                All Branches (Turkey Bangla Garments Ltd.)
              </option>
              {branches.map((b) => (
                <option key={b.id} value={b.id} className="bg-[#05112E] text-white">
                  {lang === 'bn' ? b.nameBn : b.name}
                </option>
              ))}
            </select>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-slate-400">{user.role}</span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span
              className={`text-xs font-medium ${
                settings.sampleDataMode ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {settings.sampleDataMode
                ? t(lang, 'sampleDataBadge')
                : t(lang, 'standaloneBadge')}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-mono font-semibold text-cyan-300">
              {versionLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {user.role !== 'Delivery Person' && user.role !== 'Accounts Officer' && (
            <button
              type="button"
              onClick={onOpenNewOrder}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 transition-all whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>{t(lang, 'newOrder')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Hero Grid: 3D Holographic Globe + 6 Vibrant Stat Tiles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* 3D Holographic Delivery Globe Viewport */}
        <div className="lg:col-span-5 holo-card-elevated rounded-3xl p-4 flex flex-col justify-between relative overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <h2 className="font-display text-base font-bold text-white">
                3D Logistics Command Globe
              </h2>
              <p className="text-xs text-cyan-300">
                Drag to inspect · Orbiting parcels reflect pending load
              </p>
            </div>
            {delayedCount > 0 && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{delayedCount} Delayed</span>
              </div>
            )}
          </div>

          <HolographicGlobe
            pendingCount={pendingCount}
            inTransitCount={inTransitCount + outForDeliveryCount}
            deliveredCount={deliveredCount}
            delayedCount={delayedCount}
            reducedMotion={settings.reducedMotion}
            heightClass="h-60 sm:h-72"
          />

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-cyan-500/20 text-center">
            <div>
              <p className="text-[11px] text-slate-400">Active Routes</p>
              <p className="font-mono text-sm font-bold text-cyan-300 tabular-nums">
                {inTransitCount + outForDeliveryCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Orbiting Parcels</p>
              <p className="font-mono text-sm font-bold text-amber-300 tabular-nums">
                {pendingCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Verified Delivered</p>
              <p className="font-mono text-sm font-bold text-emerald-300 tabular-nums">
                {deliveredCount}
              </p>
            </div>
          </div>
        </div>

        {/* 6 Reference-Style 3D Vibrant Stat Tiles + Quick Actions */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            {primaryTiles.map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={tile.onClick}
                  className={`group relative overflow-hidden rounded-2xl bg-gradient-to-br ${tile.gradient} border ${tile.border} p-4 text-left shadow-lg transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.98]`}
                >
                  <div className="flex flex-col items-center text-center">
                    <div className="h-10 w-10 rounded-xl bg-white/15 flex items-center justify-center mb-2.5 shadow-inner">
                      <Icon className="h-5 w-5 text-white" />
                    </div>
                    <span className="font-display text-xl sm:text-2xl font-extrabold text-white tabular-nums tracking-tight">
                      {tile.value}
                    </span>
                    <span className="mt-1 text-xs font-medium text-white/90">
                      {tile.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Secondary Operational Metrics */}
          <div className="holo-panel rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-3 gap-y-3 gap-x-4">
            <div>
              <p className="text-[11px] text-slate-400">{t(lang, 'todaysDeliveries')}</p>
              <p className="font-mono text-base font-bold text-white tabular-nums">
                {orders.length}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">{t(lang, 'confirmed')}</p>
              <p className="font-mono text-base font-bold text-cyan-300 tabular-nums">
                {confirmedCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">{t(lang, 'assigned')}</p>
              <p className="font-mono text-base font-bold text-blue-300 tabular-nums">
                {assignedCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">{t(lang, 'outForDelivery')}</p>
              <p className="font-mono text-base font-bold text-emerald-300 tabular-nums">
                {outForDeliveryCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">{t(lang, 'failedDelivery')}</p>
              <p className="font-mono text-base font-bold text-rose-300 tabular-nums">
                {failedCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">{t(lang, 'settlementPending')}</p>
              <p className="font-mono text-base font-bold text-amber-300 tabular-nums">
                {formatBDT(settlementPendingTotal)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Navigation Strip matching Reference Feature List */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab('tracking')}
          className="holo-panel rounded-2xl p-3.5 text-left hover:border-cyan-400/50 transition-colors flex items-center gap-3"
        >
          <div className="h-10 w-10 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
            <MapPin className="h-5 w-5 text-cyan-300" />
          </div>
          <div>
            <p className="text-xs font-semibold text-white">Live Route Tracking</p>
            <p className="text-[11px] text-slate-400">Verified event timeline</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('proof')}
          className="holo-panel rounded-2xl p-3.5 text-left hover:border-cyan-400/50 transition-colors flex items-center gap-3"
        >
          <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
            <Camera className="h-5 w-5 text-emerald-300" />
          </div>
          <div>
            <p className="text-xs font-semibold text-white">Delivery Proof (POD)</p>
            <p className="text-[11px] text-slate-400">Photo & signature capture</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('riders')}
          className="holo-panel rounded-2xl p-3.5 text-left hover:border-cyan-400/50 transition-colors flex items-center gap-3"
        >
          <div className="h-10 w-10 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5 text-indigo-300" />
          </div>
          <div>
            <p className="text-xs font-semibold text-white">Riders & Fleet</p>
            <p className="text-[11px] text-slate-400">Dispatch & WhatsApp call</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('cod')}
          className="holo-panel rounded-2xl p-3.5 text-left hover:border-cyan-400/50 transition-colors flex items-center gap-3"
        >
          <div className="h-10 w-10 rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center shrink-0">
            <Banknote className="h-5 w-5 text-rose-300" />
          </div>
          <div>
            <p className="text-xs font-semibold text-white">COD Reconciliation</p>
            <p className="text-[11px] text-slate-400">bKash, Nagad, Bank, Cash</p>
          </div>
        </button>
      </div>
    </div>
  );
}
