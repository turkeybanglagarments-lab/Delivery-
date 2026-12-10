'use client';

import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  HelpCircle,
  Lock,
  ShieldCheck,
  Smartphone,
  Truck,
  UserCheck,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { Language, UserAccount } from '@/lib/types';
import { t } from '@/lib/i18n';
import { useClientAppVersionLabel } from '@/lib/app-version';
import { installLocalApiBridge } from '@/lib/local-api-bridge';

if (typeof window !== 'undefined') {
  installLocalApiBridge();
}

interface StaffSummary {
  username: string;
  role: string;
  fullName: string;
  branchName: string;
}

interface LoginScreenProps {
  lang: Language;
  onChangeLang: (l: Language) => void;
  onAuthenticated: (payload: {
    user: UserAccount;
    accessToken: string;
    refreshToken: string;
    rememberDevice: boolean;
    staffAccounts?: StaffSummary[];
  }) => void;
  onOpenCustomerPortal: () => void;
}

export function LoginScreen({
  lang,
  onChangeLang,
  onAuthenticated,
  onOpenCustomerPortal,
}: LoginScreenProps) {
  const versionLabel = useClientAppVersionLabel();
  const [needsBootstrap, setNeedsBootstrap] = useState<boolean | null>(null);

  // Bootstrap setup state
  const [setupFullName, setSetupFullName] = useState('Rahim Ahmed');
  const [setupUsername, setSetupUsername] = useState('rahim.admin');
  const [setupPassword, setSetupPassword] = useState('');
  const [includeSampleRoles, setIncludeSampleRoles] = useState(true);

  // Login state
  const [identifier, setIdentifier] = useState('rahim.admin');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showForgotInfo, setShowForgotInfo] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);

  useEffect(() => {
    fetch('/api/auth/bootstrap')
      .then((r) => r.json())
      .then((d) => {
        setNeedsBootstrap(Boolean(d.needsBootstrap));
        try {
          const savedDevice = localStorage.getItem('tbg_device_meta');
          if (savedDevice) {
            const parsed = JSON.parse(savedDevice);
            if (parsed.lastUsername) {
              setIdentifier(parsed.lastUsername);
            }
            if (parsed.biometricEnrolled) setBiometricAvailable(true);
          }
        } catch {
          // Ignore storage access errors
        }
      })
      .catch(() => setNeedsBootstrap(false));
  }, []);

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (setupPassword.length < 6) {
      setError('Please choose a password of at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: setupFullName,
          username: setupUsername,
          password: setupPassword,
          includeSampleRoles,
          deviceLabel: navigator.userAgent.includes('Android')
            ? 'Android Smartphone'
            : 'Desktop Logistics Console',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Setup failed');
      } else {
        try {
          localStorage.setItem(
            'tbg_device_meta',
            JSON.stringify({
              lastUsername: data.user.username,
              biometricEnrolled: false,
            })
          );
        } catch {
          // Ignore
        }
        onAuthenticated({
          user: data.user,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          rememberDevice: true,
          staffAccounts: data.staffAccounts,
        });
      }
    } catch {
      setError('Network error during workspace initialization.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier,
          password,
          deviceLabel: navigator.userAgent.includes('Android')
            ? 'Android Smartphone'
            : 'Web Logistics Console',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Authentication failed');
      } else {
        if (rememberDevice) {
          try {
            localStorage.setItem(
              'tbg_device_meta',
              JSON.stringify({
                lastUsername: data.user.username,
                biometricEnrolled: Boolean(data.user.biometricEnrolled),
              })
            );
          } catch {
            // Ignore
          }
        }
        onAuthenticated({
          user: data.user,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          rememberDevice,
          staffAccounts: data.staffAccounts,
        });
      }
    } catch {
      setError('Unable to connect to authentication server.');
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricCheck = async () => {
    setError('');
    if (!password) {
      setError(
        'Enter your device passcode once or verify your password to unlock via Android BiometricPrompt / WebAuthn.'
      );
      return;
    }
    await handleLoginSubmit({ preventDefault: () => {} } as React.FormEvent);
  };

  return (
    <div className="min-h-screen bg-[#030A1C] cyber-grid-bg text-slate-100 flex flex-col justify-between px-4 py-6 sm:px-8">
      {/* Top Language & Portal Row */}
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onOpenCustomerPortal}
          className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl holo-panel text-xs font-medium text-cyan-300 hover:text-white transition-colors whitespace-nowrap"
        >
          <Truck className="h-4 w-4" />
          <span>{t(lang, 'customerPortalBtn')}</span>
        </button>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl holo-panel">
          <button
            type="button"
            onClick={() => onChangeLang('en')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors ${
              lang === 'en'
                ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onChangeLang('bn')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors ${
              lang === 'bn'
                ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            বাংলা
          </button>
        </div>
      </div>

      {/* Main Split Container */}
      <div className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Brand Showcase */}
        <div className="lg:col-span-6 space-y-5 text-center lg:text-left">
          <div className="inline-flex items-center gap-3.5">
            <BrandLogo size={68} />
            <div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                {t(lang, 'appName')}
              </h1>
              <p className="text-sm sm:text-base font-medium text-cyan-300">
                {t(lang, 'companyName')}
              </p>
            </div>
          </div>

          <p className="text-lg font-medium text-slate-200 max-w-md mx-auto lg:mx-0">
            {t(lang, 'tagline')}
          </p>

          <div className="grid grid-cols-2 gap-3 max-w-md mx-auto lg:mx-0 text-left">
            <div className="holo-panel rounded-xl p-3.5">
              <Globe className="h-5 w-5 text-cyan-400 mb-1.5" />
              <p className="text-xs font-semibold text-white">3D Holo Telemetry</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Live globe, route arcs & parcel sync
              </p>
            </div>
            <div className="holo-panel rounded-xl p-3.5">
              <ShieldCheck className="h-5 w-5 text-emerald-400 mb-1.5" />
              <p className="text-xs font-semibold text-white">6-Role RBAC & Offline</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Branch security & idempotent sync
              </p>
            </div>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-6">
          <div className="holo-card-elevated rounded-3xl p-6 sm:p-8 max-w-md mx-auto">
            {needsBootstrap === null ? (
              <div className="py-12 text-center text-sm text-cyan-300">
                Initializing security context...
              </div>
            ) : needsBootstrap ? (
              <form onSubmit={handleBootstrapSubmit} className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-cyan-500/20">
                  <UserCheck className="h-5 w-5 text-cyan-400" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      First-Run Workspace Setup
                    </h2>
                    <p className="text-xs text-slate-300">
                      Create your Super Admin password to lock & initialize Delivery Management.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Super Admin Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={setupFullName}
                    onChange={(e) => setSetupFullName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Super Admin Username
                  </label>
                  <input
                    type="text"
                    required
                    value={setupUsername}
                    onChange={(e) => setSetupUsername(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Set Workspace Password (min 6 chars)
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      placeholder="Enter a secure password"
                      className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-white"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={includeSampleRoles}
                    onChange={(e) => setIncludeSampleRoles(e.target.checked)}
                    className="mt-0.5 rounded border-cyan-500/40 bg-[#040E28] text-cyan-500"
                  />
                  <span>
                    Provision sample staff accounts for all 6 roles (Admin, Manager, Delivery Manager, Accounts Officer, Rider) with this workspace password for RBAC testing.
                  </span>
                </label>

                {error && (
                  <p className="text-xs text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 transition-all"
                >
                  {loading ? 'Securing Workspace...' : 'Claim Admin & Launch Dashboard'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-cyan-500/20">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      {t(lang, 'loginTitle')}
                    </h2>
                    <p className="text-xs text-slate-400">
                      Token-verified session · Asia/Dhaka · <span className="font-mono text-cyan-300">{versionLabel}</span>
                    </p>
                  </div>
                  <Lock className="h-5 w-5 text-cyan-400 shrink-0" />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t(lang, 'usernameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="rahim.admin / rider.kamrul / mobile"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t(lang, 'passwordLabel')}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-[#040E28] border border-cyan-500/30 text-sm text-white focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-white"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberDevice}
                      onChange={(e) => setRememberDevice(e.target.checked)}
                      className="rounded border-cyan-500/40 bg-[#040E28] text-cyan-500"
                    />
                    <span className="inline-flex items-center gap-1">
                      <Smartphone className="h-3.5 w-3.5 text-cyan-400" />
                      {t(lang, 'rememberDevice')}
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowForgotInfo(!showForgotInfo)}
                    className="inline-flex items-center gap-1 text-cyan-300 hover:text-white"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>{t(lang, 'forgotPassword')}</span>
                  </button>
                </div>

                {showForgotInfo && (
                  <div className="rounded-xl bg-blue-950/70 border border-cyan-500/30 p-3 text-xs text-slate-200">
                    Contact your Turkey Bangla Garments Ltd. Super Admin to reset your password or workspace credentials.
                  </div>
                )}

                {error && (
                  <p className="text-xs text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 transition-all"
                  >
                    {loading ? 'Verifying...' : t(lang, 'loginBtn')}
                  </button>

                  {biometricAvailable && (
                    <button
                      type="button"
                      onClick={handleBiometricCheck}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl holo-panel text-xs font-semibold text-cyan-300 hover:text-white transition-colors"
                    >
                      <Fingerprint className="h-4 w-4" />
                      <span>{t(lang, 'biometricBtn')}</span>
                    </button>
                  )}
                </div>

                <div className="pt-3 border-t border-cyan-500/15 text-[11px] text-slate-400">
                  <p className="font-semibold text-slate-300 mb-1">Role Usernames (if sample roles enabled):</p>
                  <div className="flex flex-wrap gap-1.5 font-mono">
                    {['rahim.admin', 'admin.tbg', 'manager.tbg', 'delivery.mgr', 'accounts.tbg', 'rider.kamrul'].map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setIdentifier(u)}
                        className="px-2 py-0.5 rounded bg-slate-800/80 text-cyan-300 hover:text-white"
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-500">
        Turkey Bangla Garments Ltd. · Standalone Delivery & Logistics Control System ·{' '}
        <span className="font-mono text-cyan-400">{versionLabel}</span>
      </footer>
    </div>
  );
}
