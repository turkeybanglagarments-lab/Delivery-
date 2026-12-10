'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  Bell,
  Camera,
  CloudOff,
  Coins,
  FileText,
  Home,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  Package,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { SplashScreen } from './SplashScreen';
import { LoginScreen } from './LoginScreen';
import { CustomerPortalView } from './CustomerPortalView';
import { DashboardView } from './DashboardView';
import { OrdersView } from './OrdersView';
import { OrderDetailModal } from './OrderDetailModal';
import { CompleteDeliveryModal } from './CompleteDeliveryModal';
import { TrackingView } from './TrackingView';
import { DeliveryProofView } from './DeliveryProofView';
import { ReportsView } from './ReportsView';
import {
  ChargesView,
  CodSettlementView,
  CouriersView,
  ReturnsView,
  RidersView,
} from './LogisticsOpsViews';
import {
  NotificationsView,
  OfflineSyncView,
  SettingsView,
} from './SystemSettingsView';
import {
  AppSettings,
  AuditLogEntry,
  Branch,
  CodCollection,
  CourierCompany,
  DeliveryChargeRule,
  DeliveryOrder,
  Language,
  LoginActivityEntry,
  NotificationItem,
  ReturnOrder,
  Rider,
  SyncQueueItem,
  UserAccount,
} from '@/lib/types';
import { t } from '@/lib/i18n';
import { hasModuleAccess } from '@/lib/permissions';
import {
  cacheOrdersOffline,
  clearCachedOrdersOffline,
  clearSyncedItems,
  enqueueOfflineTransaction,
  getCachedOrdersOffline,
  getSyncQueue,
  runAutoSync,
} from '@/lib/offline-sync';
import { WEB_APP_VERSION, useClientAppVersionLabel } from '@/lib/app-version';
import { installLocalApiBridge } from '@/lib/local-api-bridge';

if (typeof window !== 'undefined') {
  installLocalApiBridge();

  const win = window as unknown as {
    gm_authFailure?: () => void;
    __tbgMapsConsolePatched?: boolean;
  };
  win.gm_authFailure = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  };
  if (!win.__tbgMapsConsolePatched) {
    win.__tbgMapsConsolePatched = true;
    const origError = console.error;
    console.error = (...args: unknown[]) => {
      origError.apply(console, args);
      const msg = args.map((a) => String(a)).join(' ');
      if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    };
  }
}

type ActiveView =
  | 'home'
  | 'orders'
  | 'tracking'
  | 'proof'
  | 'reports'
  | 'riders'
  | 'couriers'
  | 'cod'
  | 'charges'
  | 'returns'
  | 'notifications'
  | 'sync'
  | 'settings';

const DEFAULT_SETTINGS: AppSettings = {
  companyName: 'Turkey Bangla Garments Ltd.',
  tagline: 'Smarter Delivery. Stronger Business.',
  defaultBranchId: 'br-dhaka',
  defaultLanguage: 'en',
  animationQuality: 'Balanced',
  reducedMotion: false,
  autoLogoutMinutes: 30,
  lastSyncTime: new Date().toISOString(),
  syncIntervalMinutes: 5,
  autoSyncOnReconnect: true,
  notifyWhatsappEnabled: true,
  notifySmsEnabled: true,
  notifyEmailEnabled: false,
  companyWhatsappNumber: '+8801711000000',
  googleMapsConfigured: false,
  appVersion: WEB_APP_VERSION,
  sampleDataMode: false,
};

export function TBDeliveryApp() {
  const versionLabel = useClientAppVersionLabel(WEB_APP_VERSION);
  const [showSplash, setShowSplash] = useState(true);
  const [showPublicPortal, setShowPublicPortal] = useState(false);
  const [lang, setLang] = useState<Language>('en');

  // Auth held strictly in React state/memory (never localStorage/sessionStorage)
  const [user, setUser] = useState<UserAccount | null>(null);
  const [accessToken, setAccessToken] = useState<string>('');
  const [refreshToken, setRefreshToken] = useState<string>('');

  // App state
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [showMoreDrawer, setShowMoreDrawer] = useState(false);
  const [showCreateOrderModal, setShowCreateOrderModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<DeliveryOrder | null>(null);
  const [completingOrder, setCompletingOrder] = useState<DeliveryOrder | null>(null);
  const [proofOrderId, setProofOrderId] = useState<string | undefined>(undefined);
  const [selectedBranchId, setSelectedBranchId] = useState('all');

  // Domain data
  const [branches, setBranches] = useState<Branch[]>([]);
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [riders, setRiders] = useState<Rider[]>([]);
  const [couriers, setCouriers] = useState<CourierCompany[]>([]);
  const [chargeRules, setChargeRules] = useState<DeliveryChargeRule[]>([]);
  const [codCollections, setCodCollections] = useState<CodCollection[]>([]);
  const [returns, setReturns] = useState<ReturnOrder[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loginActivity, setLoginActivity] = useState<LoginActivityEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // Offline & Sync state
  const [isOnline, setIsOnline] = useState(true);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || ''
  );
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [riderGpsLive, setRiderGpsLive] = useState(false);

  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const riderWatchRef = useRef<number | null>(null);

  // Register Service Worker, Maps quota listeners & online/offline listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (
      'serviceWorker' in navigator &&
      window.location.hostname !== 'appassets.androidplatform.net'
    ) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);

    fetch('/api/maps/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.apiKey) setMapsApiKey(String(d.apiKey));
      })
      .catch(() => {});

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
    };
  }, []);

  const refreshSyncQueueState = useCallback(async () => {
    const q = await getSyncQueue();
    setSyncQueue(q);
  }, []);

  const loadAllData = useCallback(
    async (token: string, currentRole: UserAccount['role'], branchFilter = selectedBranchId) => {
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [ordRes, setRes] = await Promise.all([
          fetch(`/api/orders?branchId=${branchFilter}`, { headers }),
          fetch('/api/settings', { headers }),
        ]);

        if (ordRes.ok) {
          const ordData = await ordRes.json();
          setOrders(ordData.orders || []);
          setBranches(ordData.branches || []);
          await cacheOrdersOffline(ordData.orders || []);
        }
        if (setRes.ok) {
          const setData = await setRes.json();
          if (setData.settings) setSettings(setData.settings);
          if (setData.branches) setBranches(setData.branches);
          setLoginActivity(setData.loginActivity || []);
          setAuditLogs(setData.auditLogs || []);
        }

        const fetches: Array<Promise<void>> = [];

        if (hasModuleAccess(currentRole, 'riders') || hasModuleAccess(currentRole, 'tracking')) {
          fetches.push(
            fetch('/api/riders', { headers })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (d?.riders) setRiders(d.riders);
              })
          );
        }
        if (hasModuleAccess(currentRole, 'couriers')) {
          fetches.push(
            fetch('/api/couriers', { headers })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (d?.couriers) setCouriers(d.couriers);
              })
          );
        }
        if (hasModuleAccess(currentRole, 'charges')) {
          fetches.push(
            fetch('/api/charges', { headers })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (d?.chargeRules) setChargeRules(d.chargeRules);
              })
          );
        }
        if (hasModuleAccess(currentRole, 'cod')) {
          fetches.push(
            fetch('/api/cod', { headers })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (d?.collections) setCodCollections(d.collections);
              })
          );
        }
        if (hasModuleAccess(currentRole, 'returns')) {
          fetches.push(
            fetch('/api/returns', { headers })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (d?.returns) setReturns(d.returns);
              })
          );
        }
        if (hasModuleAccess(currentRole, 'notifications')) {
          fetches.push(
            fetch('/api/notifications', { headers })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (d?.notifications) setNotifications(d.notifications);
              })
          );
        }

        await Promise.all(fetches);
      } catch {
        const cached = await getCachedOrdersOffline();
        if (cached.length > 0) setOrders(cached);
      }
      await refreshSyncQueueState();
    },
    [selectedBranchId, refreshSyncQueueState]
  );

  // Trigger auto-sync when connectivity returns
  const handleSyncNow = useCallback(async () => {
    if (!accessToken || !isOnline || !user) return;
    setSyncing(true);
    try {
      const res = await runAutoSync(accessToken);
      await refreshSyncQueueState();
      if (res.synced > 0) {
        setToastMsg(`Synchronized ${res.synced} offline transaction(s).`);
        await loadAllData(accessToken, user.role);
      } else if (res.failed > 0) {
        setToastMsg(`${res.failed} offline transaction(s) failed; will retry.`);
      }
    } finally {
      setSyncing(false);
    }
  }, [accessToken, isOnline, user, refreshSyncQueueState, loadAllData]);

  useEffect(() => {
    if (!isOnline || !accessToken || !settings.autoSyncOnReconnect || !user) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      const res = await runAutoSync(accessToken);
      if (cancelled) return;
      await refreshSyncQueueState();
      if (res.synced > 0) {
        setToastMsg(`Synchronized ${res.synced} offline transaction(s).`);
        await loadAllData(accessToken, user.role);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOnline, accessToken, settings.autoSyncOnReconnect, user, refreshSyncQueueState, loadAllData]);

  // Token refresh every 12 minutes
  useEffect(() => {
    if (!refreshToken) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (res.ok) {
          const d = await res.json();
          setAccessToken(d.accessToken);
        }
      } catch {
        // Offline; keep session until reconnect
      }
    }, 12 * 60 * 1000);
    return () => clearInterval(interval);
  }, [refreshToken]);

  const handleLogout = useCallback(() => {
    setRiderGpsLive(false);
    setCompletingOrder(null);
    setUser(null);
    setAccessToken('');
    setRefreshToken('');
    setSelectedOrder(null);
    setActiveView('home');
  }, []);

  // Continuous Rider Live GPS broadcast when toggled by Delivery Person
  useEffect(() => {
    if (!riderGpsLive || !user || !accessToken || user.role !== 'Delivery Person') {
      if (riderWatchRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(riderWatchRef.current);
        riderWatchRef.current = null;
      }
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    let lastSent = 0;
    const id = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now();
        if (now - lastSent < 8000) return;
        lastSent = now;
        try {
          const speedKmh =
            typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
              ? Number((pos.coords.speed * 3.6).toFixed(1))
              : undefined;
          const res = await fetch('/api/riders', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              action: 'update_location',
              self: true,
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
              accuracyMeters: Math.round(pos.coords.accuracy || 0),
              speedKmh,
              source: 'Rider Live GPS',
              liveTrackingEnabled: true,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.rider) {
              setRiders((prev) =>
                prev.map((r) => (r.id === data.rider.id ? data.rider : r))
              );
            }
          }
        } catch {
          // Will retry on next watchPosition update
        }
      },
      () => {
        setRiderGpsLive(false);
        setToastMsg('Unable to read Rider Live GPS. Check location permission.');
      },
      { enableHighAccuracy: true, maximumAge: 6000, timeout: 12000 }
    );
    riderWatchRef.current = id;

    return () => {
      navigator.geolocation.clearWatch(id);
      riderWatchRef.current = null;
    };
  }, [riderGpsLive, user, accessToken]);

  // Inactivity auto-logout
  useEffect(() => {
    if (!user) return;
    const resetTimer = () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = setTimeout(
        handleLogout,
        Math.max(5, settings.autoLogoutMinutes) * 60 * 1000
      );
    };
    resetTimer();
    window.addEventListener('pointerdown', resetTimer);
    window.addEventListener('keydown', resetTimer);
    return () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
    };
  }, [user, settings.autoLogoutMinutes, handleLogout]);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(''), 4000);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );
  const pendingSyncCount = useMemo(
    () => syncQueue.filter((q) => q.status === 'Pending' || q.status === 'Failed').length,
    [syncQueue]
  );

  if (showSplash) {
    return (
      <SplashScreen
        reducedMotion={settings.reducedMotion}
        onFinish={() => setShowSplash(false)}
      />
    );
  }

  const quotaBanner = mapsQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (showPublicPortal) {
    return (
      <>
        {quotaBanner}
        <CustomerPortalView
          lang={lang}
          mapsApiKey={mapsApiKey}
          onBack={() => setShowPublicPortal(false)}
        />
      </>
    );
  }

  if (!user || !accessToken) {
    return (
      <LoginScreen
        lang={lang}
        onChangeLang={setLang}
        onOpenCustomerPortal={() => setShowPublicPortal(true)}
        onAuthenticated={async ({ user: loggedUser, accessToken: tok, refreshToken: rTok }) => {
          setUser(loggedUser);
          setAccessToken(tok);
          setRefreshToken(rTok);
          setActiveView('home');
          await loadAllData(tok, loggedUser.role, 'all');
        }}
      />
    );
  }

  const rawNavItems: Array<{
    id: ActiveView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    module: Parameters<typeof hasModuleAccess>[1];
    primaryMobile?: boolean;
  }> = [
    { id: 'home', label: t(lang, 'home'), icon: Home, module: 'dashboard', primaryMobile: true },
    { id: 'orders', label: t(lang, 'orders'), icon: Package, module: 'orders', primaryMobile: true },
    { id: 'tracking', label: t(lang, 'tracking'), icon: MapPin, module: 'tracking', primaryMobile: true },
    { id: 'reports', label: t(lang, 'reports'), icon: FileText, module: 'reports', primaryMobile: true },
    { id: 'proof', label: t(lang, 'proof'), icon: Camera, module: 'proof' },
    { id: 'riders', label: t(lang, 'riders'), icon: Users, module: 'riders' },
    { id: 'couriers', label: 'Courier Services', icon: Truck, module: 'couriers' },
    { id: 'cod', label: t(lang, 'codSettlement'), icon: Banknote, module: 'cod' },
    { id: 'charges', label: t(lang, 'deliveryCharges'), icon: Coins, module: 'charges' },
    { id: 'returns', label: t(lang, 'returnManagement'), icon: RotateCcw, module: 'returns' },
    { id: 'notifications', label: t(lang, 'notifications'), icon: Bell, module: 'notifications' },
    { id: 'sync', label: t(lang, 'offlineSync'), icon: RefreshCw, module: 'dashboard' },
    { id: 'settings', label: t(lang, 'settings'), icon: Settings, module: 'dashboard' },
  ];
  const navItems = rawNavItems.filter((item) => hasModuleAccess(user.role, item.module));

  const mobileTabs = navItems.filter((i) => i.primaryMobile).slice(0, 4);

  const navigateTo = (view: ActiveView) => {
    setActiveView(view);
    setShowMoreDrawer(false);
  };

  return (
    <div className="min-h-screen bg-[#030A1C] cyber-grid-bg text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#040D24]/95 border-r border-cyan-500/20 p-4 justify-between z-30 no-print">
        <div className="space-y-6 overflow-y-auto pr-1">
          <div className="flex items-center gap-3 px-1">
            <BrandLogo size={42} />
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-white truncate">
                {t(lang, 'appName')}
              </p>
              <p className="text-[11px] text-cyan-300 truncate">
                {t(lang, 'companyName')}
              </p>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full min-h-[42px] px-3.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md shadow-cyan-500/20'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'notifications' && unreadNotifCount > 0 && (
                    <span className="font-mono text-[11px] text-amber-300">
                      {unreadNotifCount}
                    </span>
                  )}
                  {item.id === 'sync' && pendingSyncCount > 0 && (
                    <span className="font-mono text-[11px] text-amber-300">
                      {pendingSyncCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-cyan-500/20 space-y-2">
          <div className="px-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>Version</span>
            <span className="font-mono font-semibold text-cyan-300">{versionLabel}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowPublicPortal(true)}
            className="w-full min-h-[40px] px-3 rounded-xl holo-panel text-xs font-medium text-cyan-300 hover:text-white flex items-center gap-2"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Customer Portal</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[40px] px-3 rounded-xl bg-rose-950/50 border border-rose-500/30 text-xs font-semibold text-rose-200 hover:text-white flex items-center gap-2"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {quotaBanner}
        {/* Top App Bar (3-Zone Contract) */}
        <header className="sticky top-0 z-20 bg-[#030A1C]/90 border-b border-cyan-500/20 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden">
              <BrandLogo size={34} />
            </div>
            <span className="font-display text-sm sm:text-base font-bold text-white whitespace-nowrap truncate">
              {t(lang, 'appName')}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {user.role === 'Delivery Person' && (
              <button
                type="button"
                onClick={() => {
                  if (!riderGpsLive && (typeof navigator === 'undefined' || !navigator.geolocation)) {
                    setToastMsg('GPS geolocation is not available on this device.');
                    return;
                  }
                  setRiderGpsLive((v) => !v);
                }}
                className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  riderGpsLive
                    ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                    : 'holo-panel text-slate-300 hover:text-white'
                }`}
              >
                <Radio className={`h-3.5 w-3.5 ${riderGpsLive ? 'animate-pulse text-amber-300' : ''}`} />
                <span className="hidden sm:inline">
                  {riderGpsLive ? 'Rider Live On' : 'Share Rider GPS'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigateTo('sync')}
              className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                isOnline
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                  : 'bg-amber-500/20 border-amber-400/40 text-amber-300'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {isOnline ? t(lang, 'onlineMode') : t(lang, 'offlineMode')}
              </span>
              {pendingSyncCount > 0 && (
                <span className="font-mono">({pendingSyncCount})</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
              className="min-h-[36px] px-2.5 rounded-lg holo-panel text-xs font-semibold text-cyan-300 hover:text-white whitespace-nowrap"
            >
              {lang === 'en' ? 'বাংলা' : 'EN'}
            </button>

            <button
              type="button"
              onClick={() => navigateTo('notifications')}
              aria-label="Notifications"
              className="relative min-h-[38px] min-w-[38px] rounded-xl holo-panel flex items-center justify-center text-slate-200 hover:text-white"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center">
                  {unreadNotifCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateTo('settings')}
              aria-label="Profile & Settings"
              className="min-h-[38px] px-2.5 rounded-xl bg-gradient-to-r from-blue-600/40 to-cyan-500/30 border border-cyan-400/40 text-xs font-semibold text-white whitespace-nowrap hidden sm:inline-flex items-center gap-1.5"
            >
              <span>{user.fullName.split(' ')[0]}</span>
            </button>
          </div>
        </header>

        {/* Toast Feedback */}
        {toastMsg && (
          <div className="mx-4 sm:mx-6 mt-3 rounded-xl bg-cyan-950/80 border border-cyan-400/40 px-4 py-2.5 text-xs text-cyan-200 flex items-center justify-between">
            <span>{toastMsg}</span>
            <button type="button" onClick={() => setToastMsg('')}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Active View Viewport */}
        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeView === 'home' && (
            <DashboardView
              lang={lang}
              user={user}
              branches={branches}
              selectedBranchId={selectedBranchId}
              onSelectBranch={(bid) => {
                setSelectedBranchId(bid);
                loadAllData(accessToken, user.role, bid);
              }}
              orders={orders}
              codCollections={codCollections}
              returns={returns}
              settings={settings}
              onNavigateTab={(tab) => navigateTo(tab as ActiveView)}
              onOpenNewOrder={() => {
                setActiveView('orders');
                setShowCreateOrderModal(true);
              }}
            />
          )}

          {activeView === 'orders' && (
            <OrdersView
              lang={lang}
              user={user}
              accessToken={accessToken}
              mapsApiKey={mapsApiKey}
              orders={orders}
              branches={branches}
              couriers={couriers}
              riders={riders}
              showCreateModal={showCreateOrderModal}
              onToggleCreateModal={setShowCreateOrderModal}
              onSelectOrder={(ord) => setSelectedOrder(ord)}
              onCompleteOrder={(ord) => setCompletingOrder(ord)}
              onOrderCreated={(newOrd) => {
                setOrders((prev) => [newOrd, ...prev]);
                setToastMsg(`Order ${newOrd.deliveryOrderId} created.`);
              }}
              onOrderUpdated={(updated) => {
                setOrders((prev) =>
                  prev.map((o) => (o.id === updated.id ? updated : o))
                );
                if (selectedOrder?.id === updated.id) {
                  setSelectedOrder(updated);
                }
              }}
            />
          )}

          {activeView === 'tracking' && (
            <TrackingView
              lang={lang}
              user={user}
              accessToken={accessToken}
              mapsApiKey={mapsApiKey}
              orders={orders}
              riders={riders}
              reducedMotion={settings.reducedMotion}
              onOpenCustomerPortal={() => setShowPublicPortal(true)}
              onOrderUpdated={(updated) => {
                setOrders((prev) =>
                  prev.map((o) => (o.id === updated.id ? updated : o))
                );
              }}
              onRiderUpdated={(updatedRider) => {
                setRiders((prev) =>
                  prev.map((r) => (r.id === updatedRider.id ? updatedRider : r))
                );
              }}
            />
          )}

          {activeView === 'proof' && (
            <DeliveryProofView
              lang={lang}
              accessToken={accessToken}
              orders={orders}
              initialOrderId={proofOrderId}
              isOnline={isOnline}
              onOrderUpdated={(updated) => {
                setOrders((prev) =>
                  prev.map((o) => (o.id === updated.id ? updated : o))
                );
                loadAllData(accessToken, user.role);
              }}
            />
          )}

          {activeView === 'reports' && (
            <ReportsView
              lang={lang}
              accessToken={accessToken}
              orders={orders}
              branches={branches}
              codCollections={codCollections}
              returns={returns}
              riders={riders}
            />
          )}

          {activeView === 'riders' && (
            <RidersView
              accessToken={accessToken}
              mapsApiKey={mapsApiKey}
              user={user}
              riders={riders}
              branches={branches}
              orders={orders}
              onRefresh={() => loadAllData(accessToken, user.role)}
              onRiderUpdated={(updatedRider) => {
                setRiders((prev) =>
                  prev.map((r) => (r.id === updatedRider.id ? updatedRider : r))
                );
              }}
            />
          )}

          {activeView === 'couriers' && (
            <CouriersView
              accessToken={accessToken}
              couriers={couriers}
              onRefresh={() => loadAllData(accessToken, user.role)}
            />
          )}

          {activeView === 'cod' && (
            <CodSettlementView
              accessToken={accessToken}
              user={user}
              collections={codCollections}
              orders={orders}
              onRefresh={() => loadAllData(accessToken, user.role)}
            />
          )}

          {activeView === 'charges' && (
            <ChargesView
              accessToken={accessToken}
              user={user}
              chargeRules={chargeRules}
              onRefresh={() => loadAllData(accessToken, user.role)}
            />
          )}

          {activeView === 'returns' && (
            <ReturnsView
              accessToken={accessToken}
              user={user}
              returns={returns}
              onRefresh={() => loadAllData(accessToken, user.role)}
            />
          )}

          {activeView === 'notifications' && (
            <NotificationsView
              lang={lang}
              accessToken={accessToken}
              notifications={notifications}
              onRefresh={() => loadAllData(accessToken, user.role)}
            />
          )}

          {activeView === 'sync' && (
            <OfflineSyncView
              queue={syncQueue}
              isOnline={isOnline}
              syncing={syncing}
              onSyncNow={handleSyncNow}
              onSimulateOfflineTx={async () => {
                const target = orders[0];
                if (!target) {
                  setToastMsg('Create a delivery order first to test offline queueing.');
                  return;
                }
                await enqueueOfflineTransaction('STATUS_UPDATE', {
                  orderId: target.id,
                  deliveryOrderId: target.deliveryOrderId,
                  newStatus: target.status,
                  remarks: 'Queued offline verification checkpoint',
                });
                await refreshSyncQueueState();
                setToastMsg('Queued offline transaction in IndexedDB.');
              }}
              onClearSynced={async () => {
                await clearSyncedItems();
                await refreshSyncQueueState();
              }}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              lang={lang}
              onChangeLang={setLang}
              accessToken={accessToken}
              user={user}
              settings={settings}
              loginActivity={loginActivity}
              auditLogs={auditLogs}
              onSettingsUpdated={(s) => setSettings(s)}
              onResetSampleData={async () => {
                const res = await fetch('/api/settings', {
                  method: 'PATCH',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`,
                  },
                  body: JSON.stringify({ action: 'clear_all_data' }),
                });
                if (res.ok) {
                  await clearCachedOrdersOffline();
                  setOrders([]);
                  setRiders([]);
                  setCouriers([]);
                  setChargeRules([]);
                  setCodCollections([]);
                  setReturns([]);
                  setNotifications([]);
                  setAuditLogs([]);
                  await loadAllData(accessToken, user.role);
                  setToastMsg('All sample & operational data cleared. Ready for fresh data entry.');
                }
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (5 Tabs matching Reference Image) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#040D24]/95 border-t border-cyan-500/25 grid grid-cols-5 items-center px-1 no-print"
      >
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-cyan-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[10px] font-medium truncate max-w-[68px]">
                {item.label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setShowMoreDrawer(true)}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
            showMoreDrawer ? 'text-cyan-300' : 'text-slate-400 hover:text-white'
          }`}
        >
          <LayoutGrid className="h-5 w-5" />
          <span className="text-[10px] font-medium">{t(lang, 'more')}</span>
        </button>
      </nav>

      {/* Mobile "More" Operations Drawer */}
      {showMoreDrawer && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/70 flex items-end">
          <div className="w-full holo-card-elevated rounded-t-3xl p-5 space-y-4 max-h-[82vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-cyan-500/20">
              <div>
                <p className="font-display text-base font-bold text-white">
                  Logistics Modules
                </p>
                <p className="text-xs text-cyan-300">
                  {user.fullName} · {user.role} ·{' '}
                  <span className="font-mono text-slate-300">{versionLabel}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMoreDrawer(false)}
                className="p-2 rounded-xl bg-slate-800 text-slate-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {navItems
                .filter((i) => !i.primaryMobile)
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className="min-h-[48px] p-3 rounded-xl holo-panel text-left flex items-center gap-2.5 text-xs font-semibold text-white"
                    >
                      <Icon className="h-4 w-4 text-cyan-400 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-cyan-500/20">
              <button
                type="button"
                onClick={() => {
                  setShowMoreDrawer(false);
                  setShowPublicPortal(true);
                }}
                className="min-h-[44px] rounded-xl holo-panel text-xs font-semibold text-cyan-300"
              >
                Customer Portal
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[44px] rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs font-semibold text-rose-200"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Detail Modal */}
      {selectedOrder && (
        <OrderDetailModal
          order={selectedOrder}
          user={user}
          accessToken={accessToken}
          mapsApiKey={mapsApiKey}
          couriers={couriers}
          riders={riders}
          isOnline={isOnline}
          onClose={() => setSelectedOrder(null)}
          onOrderUpdated={(updated) => {
            setSelectedOrder(updated);
            setOrders((prev) =>
              prev.map((o) => (o.id === updated.id ? updated : o))
            );
          }}
          onOpenProof={(ord) => {
            setSelectedOrder(null);
            setProofOrderId(ord.id);
            setActiveView('proof');
          }}
          onCompleteOrder={(ord) => {
            setSelectedOrder(null);
            setCompletingOrder(ord);
          }}
          onRefreshAll={() => loadAllData(accessToken, user.role)}
        />
      )}

      {/* Done Delivery + Proof Photo + Direct Company WhatsApp Report Modal */}
      {completingOrder && (
        <CompleteDeliveryModal
          order={completingOrder}
          user={user}
          accessToken={accessToken}
          companyName={settings.companyName}
          defaultWhatsappNumber={settings.companyWhatsappNumber || '+8801711000000'}
          onClose={() => setCompletingOrder(null)}
          onCompleted={(updated) => {
            setOrders((prev) =>
              prev.map((o) => (o.id === updated.id ? updated : o))
            );
            if (selectedOrder?.id === updated.id) {
              setSelectedOrder(updated);
            }
            setToastMsg(`Order ${updated.deliveryOrderId} marked Delivered & WhatsApp ready.`);
            loadAllData(accessToken, user.role);
          }}
        />
      )}
    </div>
  );
}
