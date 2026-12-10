'use client';

import React, { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  Branch,
  CodCollection,
  DeliveryOrder,
  Language,
  ReturnOrder,
  Rider,
} from '@/lib/types';
import { formatBDT, formatDateBD, t } from '@/lib/i18n';

interface ReportsViewProps {
  lang: Language;
  accessToken: string;
  orders: DeliveryOrder[];
  branches: Branch[];
  codCollections: CodCollection[];
  returns: ReturnOrder[];
  riders: Rider[];
}

interface ReportData {
  range: string;
  sampleDataMode: boolean;
  summary: {
    totalOrders: number;
    deliveredCount: number;
    failedCount: number;
    codTotal: number;
  };
  courierBreakdown: Array<{ name: string; count: number; percentage: number }>;
  performanceSeries: Array<{ label: string; delivered: number; failed: number }>;
  riderPerformance: Array<{
    name: string;
    branch: string;
    delivered: number;
    codToday: number;
  }>;
}

const DONUT_COLORS = ['#10B981', '#0EA5E9', '#F59E0B', '#F43F5E', '#8B5CF6'];

export function ReportsView({
  lang,
  accessToken,
  orders,
  branches,
  codCollections,
  returns,
  riders,
}: ReportsViewProps) {
  const [range, setRange] = useState<'today' | '7d' | '30d'>('7d');
  const [branchId, setBranchId] = useState('all');
  const [reportType, setReportType] = useState('Daily Delivery Report');
  const [report, setReport] = useState<ReportData | null>(null);

  useEffect(() => {
    fetch(`/api/reports?range=${range}&branchId=${branchId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setReport(d);
      })
      .catch(() => {});
  }, [range, branchId, accessToken]);

  const series = report?.performanceSeries || [];
  const maxDelivered = Math.max(1, ...series.map((s) => s.delivered));
  const hasChartData = series.some((s) => s.delivered > 0);

  const courierList = report?.courierBreakdown || [];

  const deliveredStat =
    report?.summary.deliveredCount ??
    orders.filter((o) => o.status === 'Delivered' || o.status === 'Partial Delivery').length;
  const failedStat =
    report?.summary.failedCount ??
    orders.filter((o) => o.status === 'Delivery Failed' || o.status === 'Cancelled').length;
  const codStat =
    report?.summary.codTotal ??
    codCollections.reduce((sum, c) => sum + c.collectedAmount, 0);

  const donutSegments = courierList.reduce<
    Array<{
      name: string;
      count: number;
      percentage: number;
      color: string;
      dasharray: string;
      dashoffset: number;
    }>
  >((acc, item, idx) => {
    const r = 42;
    const c = 2 * Math.PI * r;
    const prevOffset = acc.reduce((sum, prev) => sum + (prev.percentage / 100) * c, 0);
    const dash = (item.percentage / 100) * c;
    acc.push({
      ...item,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
      dasharray: `${dash} ${c - dash}`,
      dashoffset: -prevOffset,
    });
    return acc;
  }, []);

  const handleExportCsv = () => {
    const rows = [
      ['Order ID', 'Invoice', 'Customer', 'Branch', 'Courier', 'Status', 'Order Amount', 'COD', 'Date'],
      ...orders.map((o) => [
        o.deliveryOrderId,
        o.salesInvoiceNumber,
        `"${o.customerName}"`,
        `"${o.branchName}"`,
        `"${o.courierName}"`,
        o.status,
        String(o.orderAmount),
        String(o.codAmount),
        formatDateBD(o.createdAt),
      ]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tbg-${reportType.toLowerCase().replace(/\s+/g, '-')}-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            {t(lang, 'reports')}
          </h1>
          <p className="text-xs text-slate-400">
            Live Delivery Analytics · Role & branch scoped
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl holo-panel text-xs font-semibold text-cyan-300 hover:text-white"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-semibold text-white"
          >
            <Printer className="h-4 w-4" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {/* Timeframe & Report Selector */}
      <div className="holo-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-[#040E28]">
          {[
            { id: 'today', label: t(lang, 'today') },
            { id: '7d', label: t(lang, 'days7') },
            { id: '30d', label: t(lang, 'days30') },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setRange(btn.id as 'today' | '7d' | '30d')}
              className={`min-h-[34px] px-4 rounded-lg text-xs font-semibold transition-colors ${
                range === btn.id
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            aria-label="Select Report Type"
            className="min-h-[38px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          >
            {[
              'Daily Delivery Report',
              'Monthly Delivery Report',
              'Branch-wise Delivery Report',
              'Courier-wise Report',
              'Rider Performance Report',
              'COD Collection Report',
              'Courier Settlement Report',
              'Delivery Charge Report',
              'Failed & Return Report',
              'Shipment Delay Report',
            ].map((rt) => (
              <option key={rt} value={rt}>
                {rt}
              </option>
            ))}
          </select>

          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            aria-label="Filter Report Branch"
            className="min-h-[38px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white"
          >
            <option value="all">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Reference-Image Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Delivery Performance Bar + Trend Line Chart */}
        <div className="lg:col-span-7 holo-card-elevated rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white">
              {t(lang, 'deliveryPerformance')}
            </h2>
            <span className="text-xs text-cyan-300 font-mono">{reportType}</span>
          </div>

          <div className="relative h-52 pt-6 pb-6 px-2 flex items-end justify-between gap-3 border-b border-cyan-500/20">
            {series.map((pt) => {
              const hPct = hasChartData
                ? Math.max(8, Math.round((pt.delivered / maxDelivered) * 100))
                : 4;
              return (
                <div
                  key={pt.label}
                  className="flex-1 flex flex-col items-center justify-end h-full gap-1.5"
                >
                  <span className="text-[11px] font-mono text-cyan-200 tabular-nums">
                    {pt.delivered}
                  </span>
                  <div
                    className={`w-full max-w-[36px] rounded-t-lg transition-all duration-300 ${
                      hasChartData
                        ? 'bg-gradient-to-t from-blue-700 via-blue-500 to-cyan-300 shadow-lg shadow-cyan-500/25'
                        : 'bg-cyan-500/20'
                    }`}
                    style={{ height: `${hPct}%` }}
                  />
                  <span className="text-[11px] text-slate-400">{pt.label}</span>
                </div>
              );
            })}
            {!hasChartData && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <span className="px-3 py-1.5 rounded-xl bg-[#040E28]/90 border border-cyan-500/25 text-xs text-slate-300">
                  No delivery analytics recorded yet
                </span>
              </div>
            )}
          </div>

          {/* 3 Summary Tiles matching Reference Image */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-gradient-to-br from-[#14B87A] to-[#066944] p-3.5 text-center">
              <p className="font-display text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                {deliveredStat}
              </p>
              <p className="text-xs text-white/90">{t(lang, 'delivered')}</p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-[#EF4444] to-[#991B1B] p-3.5 text-center">
              <p className="font-display text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                {failedStat}
              </p>
              <p className="text-xs text-white/90">Failed</p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-[#F97316] to-[#B45309] p-3.5 text-center">
              <p className="font-display text-lg sm:text-2xl font-extrabold text-white tabular-nums">
                {formatBDT(codStat)}
              </p>
              <p className="text-xs text-white/90">COD</p>
            </div>
          </div>
        </div>

        {/* Courier Performance Donut + Rider Table */}
        <div className="lg:col-span-5 space-y-5">
          <div className="holo-card-elevated rounded-3xl p-5">
            <h2 className="font-display text-base font-bold text-white mb-4">
              {t(lang, 'courierPerformance')}
            </h2>

            <div className="flex flex-col sm:flex-row items-center gap-6">
              <svg width="132" height="132" viewBox="0 0 110 110" className="shrink-0">
                <circle
                  cx="55"
                  cy="55"
                  r="42"
                  fill="none"
                  stroke="rgba(56,189,248,0.12)"
                  strokeWidth="16"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.name}
                    cx="55"
                    cy="55"
                    r="42"
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="16"
                    strokeDasharray={seg.dasharray}
                    strokeDashoffset={seg.dashoffset}
                    transform="rotate(-90 55 55)"
                  />
                ))}
              </svg>

              <div className="flex-1 w-full space-y-2.5">
                {donutSegments.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No courier deliveries recorded yet. Add new orders to see courier share.
                  </p>
                ) : (
                  donutSegments.map((seg) => (
                    <div
                      key={seg.name}
                      className="flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="text-slate-200 font-medium">{seg.name}</span>
                      </div>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {seg.percentage}%
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="holo-panel rounded-3xl p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              Rider & Settlement Summary
            </h3>
            <div className="space-y-2 text-xs">
              {riders.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">
                  No riders added yet.
                </p>
              ) : (
                riders.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between py-1.5 border-b border-cyan-500/15 last:border-0"
                  >
                    <div>
                      <p className="font-semibold text-white">{r.name}</p>
                      <p className="text-[11px] text-slate-400">{r.branchName}</p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <p className="text-emerald-300 font-bold">{r.totalDelivered} deliv</p>
                      <p className="text-[11px] text-amber-300">
                        {formatBDT(r.codCollectedToday)}
                      </p>
                    </div>
                  </div>
                ))
              )}
              <div className="pt-1 flex items-center justify-between text-slate-300">
                <span>Active Returns Logged</span>
                <span className="font-mono font-bold text-cyan-300">{returns.length}</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>COD Receipts Logged</span>
                <span className="font-mono font-bold text-cyan-300">{codCollections.length}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
