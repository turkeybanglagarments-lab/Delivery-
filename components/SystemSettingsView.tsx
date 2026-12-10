'use client';

import React, { useState } from 'react';
import {
  Bell,
  Building2,
  Check,
  CheckCircle2,
  CloudOff,
  Download,
  FileCode2,
  Fingerprint,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  AppSettings,
  AuditLogEntry,
  Language,
  LoginActivityEntry,
  NotificationItem,
  SyncQueueItem,
  UserAccount,
} from '@/lib/types';
import { formatDateTimeBD, t } from '@/lib/i18n';
import { DELIVERABLE_ARTIFACTS } from '@/lib/deliverables';
import { useClientAppVersionLabel } from '@/lib/app-version';

export function NotificationsView({
  lang,
  accessToken,
  notifications,
  onRefresh,
}: {
  lang: Language;
  accessToken: string;
  notifications: NotificationItem[];
  onRefresh: () => void;
}) {
  const markAll = async () => {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ markAllRead: true }),
    });
    onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            {t(lang, 'notifications')}
          </h1>
          <p className="text-xs text-slate-400">
            In-App, Push, WhatsApp & SMS alerts in English and বাংলা
          </p>
        </div>
        <button
          type="button"
          disabled={notifications.length === 0}
          onClick={markAll}
          className="min-h-[40px] px-3.5 rounded-xl holo-panel text-xs font-semibold text-cyan-300 hover:text-white inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Check className="h-4 w-4" />
          <span>Mark All Read</span>
        </button>
      </div>

      <div className="space-y-3">
        {notifications.length === 0 ? (
          <div className="holo-panel rounded-2xl p-8 text-center space-y-2">
            <Bell className="h-8 w-8 text-cyan-400 mx-auto" />
            <p className="text-sm font-semibold text-white">No notifications yet</p>
            <p className="text-xs text-slate-400">
              Delivery alerts, WhatsApp updates, and rider status notifications will appear here.
            </p>
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`holo-panel rounded-2xl p-4 flex items-start gap-3 ${
                n.read ? 'opacity-75' : 'border-cyan-400/50'
              }`}
            >
              <Bell className="h-5 w-5 text-cyan-400 mt-0.5 shrink-0" />
              <div className="flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-white">
                    {lang === 'bn' ? n.titleBn : n.titleEn}
                  </p>
                  <span className="text-[11px] font-mono text-cyan-300">
                    {n.channel} · {formatDateTimeBD(n.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  {lang === 'bn' ? n.messageBn : n.messageEn}
                </p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function OfflineSyncView({
  queue,
  isOnline,
  syncing,
  onSyncNow,
  onSimulateOfflineTx,
  onClearSynced,
}: {
  queue: SyncQueueItem[];
  isOnline: boolean;
  syncing: boolean;
  onSyncNow: () => void;
  onSimulateOfflineTx: () => void;
  onClearSynced: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Offline Mode & Auto Sync Queue
          </h1>
          <p className="text-xs text-slate-400">
            IndexedDB local storage with unique transaction IDs & server idempotency
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onSimulateOfflineTx}
            className="min-h-[40px] px-3.5 rounded-xl holo-panel text-xs font-semibold text-amber-300 hover:text-white inline-flex items-center gap-1.5"
          >
            <CloudOff className="h-4 w-4" />
            <span>Queue Offline Test Tx</span>
          </button>
          <button
            type="button"
            disabled={syncing || !isOnline}
            onClick={onSyncNow}
            className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
          </button>
          <button
            type="button"
            onClick={onClearSynced}
            className="min-h-[40px] px-3 rounded-xl holo-panel text-xs text-slate-300 hover:text-white inline-flex items-center gap-1"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Synced</span>
          </button>
        </div>
      </div>

      {queue.length === 0 ? (
        <div className="holo-panel rounded-2xl p-8 text-center space-y-2">
          <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
          <p className="text-sm font-semibold text-white">All offline transactions synchronized</p>
          <p className="text-xs text-slate-400">
            Any delivery updates or COD receipts recorded without internet are safely queued here and auto-synced when reconnected.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {queue.map((item) => (
            <div
              key={item.id}
              className="holo-card-elevated rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div>
                <p className="font-mono font-bold text-white">
                  {item.transactionId} · {item.type}
                </p>
                <p className="text-slate-400 font-mono mt-0.5">
                  Created: {formatDateTimeBD(item.createdAt)} · Attempts: {item.attempts}
                </p>
                {item.lastError && (
                  <p className="text-rose-300 mt-1">Error: {item.lastError}</p>
                )}
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  item.status === 'Synced'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : item.status === 'Failed'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {item.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SettingsView({
  lang,
  onChangeLang,
  accessToken,
  user,
  settings,
  loginActivity,
  auditLogs,
  onSettingsUpdated,
  onResetSampleData,
}: {
  lang: Language;
  onChangeLang: (l: Language) => void;
  accessToken: string;
  user: UserAccount;
  settings: AppSettings;
  loginActivity: LoginActivityEntry[];
  auditLogs: AuditLogEntry[];
  onSettingsUpdated: (s: AppSettings) => void;
  onResetSampleData: () => void;
}) {
  const versionLabel = useClientAppVersionLabel(settings.appVersion);
  const isAdmin = user.role === 'Super Admin' || user.role === 'Admin';
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [tagline, setTagline] = useState(settings.tagline);
  const [companyWhatsappNumber, setCompanyWhatsappNumber] = useState(
    settings.companyWhatsappNumber || '+8801711000000'
  );
  const [autoLogoutMinutes, setAutoLogoutMinutes] = useState(
    String(settings.autoLogoutMinutes)
  );
  const [notifyWhatsapp, setNotifyWhatsapp] = useState(settings.notifyWhatsappEnabled);
  const [notifySms, setNotifySms] = useState(settings.notifySmsEnabled);
  const [notifyEmail, setNotifyEmail] = useState(settings.notifyEmailEnabled);
  const [reducedMotion, setReducedMotion] = useState(settings.reducedMotion);
  const [saveMsg, setSaveMsg] = useState('');
  const [confirmClearData, setConfirmClearData] = useState(false);
  const [selectedArtifactId, setSelectedArtifactId] = useState(
    DELIVERABLE_ARTIFACTS[0].id
  );

  const selectedArtifact =
    DELIVERABLE_ARTIFACTS.find((a) => a.id === selectedArtifactId) ||
    DELIVERABLE_ARTIFACTS[0];

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMsg('');
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        companyName,
        tagline,
        companyWhatsappNumber,
        autoLogoutMinutes: Number(autoLogoutMinutes) || 30,
        notifyWhatsappEnabled: notifyWhatsapp,
        notifySmsEnabled: notifySms,
        notifyEmailEnabled: notifyEmail,
        reducedMotion,
        defaultLanguage: lang,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setSaveMsg(data.error || 'Failed to save settings');
    } else {
      onSettingsUpdated(data.settings);
      setSaveMsg('Settings updated.');
    }
  };

  const handleEnrollBiometric = async () => {
    const res = await fetch('/api/auth/biometric-enroll', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ enrolled: !user.biometricEnrolled }),
    });
    if (res.ok) {
      const data = await res.json();
      try {
        localStorage.setItem(
          'tbg_device_meta',
          JSON.stringify({
            lastUsername: user.username,
            biometricEnrolled: data.biometricEnrolled,
          })
        );
      } catch {
        // Ignore
      }
      setSaveMsg(
        data.biometricEnrolled
          ? 'Biometric Quick-Unlock enabled for this device.'
          : 'Biometric Quick-Unlock disabled.'
      );
    }
  };

  const downloadArtifact = () => {
    const blob = new Blob([selectedArtifact.content], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = selectedArtifact.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">
          {t(lang, 'settings')} & System Preferences
        </h1>
        <p className="text-xs text-slate-400">
          <span className="font-mono font-semibold text-cyan-300">{versionLabel}</span> ·{' '}
          {user.fullName} ({user.role})
        </p>
      </div>

      <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* General, Language & Motion Preferences */}
        <div className="holo-card-elevated rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-base font-bold text-white">
            Preferences & Accessibility
          </h2>

          <div>
            <label className="block text-xs text-slate-300 mb-1.5">Language</label>
            <div className="inline-flex gap-2">
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold ${
                  lang === 'en'
                    ? 'bg-blue-600 text-white'
                    : 'holo-panel text-slate-300'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('bn')}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold ${
                  lang === 'bn'
                    ? 'bg-blue-600 text-white'
                    : 'holo-panel text-slate-300'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 py-2 cursor-pointer">
            <div>
              <p className="text-xs font-semibold text-white">Reduced Motion (3D & UI)</p>
              <p className="text-[11px] text-slate-400">
                Pauses continuous 3D orbit & particle motion for battery saving
              </p>
            </div>
            <input
              type="checkbox"
              checked={reducedMotion}
              onChange={(e) => setReducedMotion(e.target.checked)}
              className="h-4 w-4 rounded border-cyan-500/40 bg-[#040E28] text-cyan-500"
            />
          </label>

          <div className="pt-2 border-t border-cyan-500/15 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleEnrollBiometric}
              className="min-h-[40px] px-3.5 rounded-xl holo-panel text-xs font-semibold text-cyan-300 hover:text-white inline-flex items-center gap-2"
            >
              <Fingerprint className="h-4 w-4" />
              <span>Toggle Biometric Unlock</span>
            </button>

            <button
              type="submit"
              className="min-h-[40px] px-5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-bold text-white"
            >
              Save Preferences
            </button>
          </div>
        </div>

        {/* Company Profile & Standalone Operations */}
        <div className="holo-card-elevated rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Building2 className="h-4 w-4 text-cyan-400" />
              <span>Company & Standalone Operations</span>
            </h2>
            <span className="text-xs font-semibold text-emerald-300">
              {settings.sampleDataMode ? 'Sample Mode' : 'Clean Live DB'}
            </span>
          </div>

          <div className="rounded-xl bg-[#040E28]/80 border border-cyan-500/20 px-3 py-2 flex items-center justify-between text-xs">
            <span className="text-slate-400">Installed App Version</span>
            <span className="font-mono font-semibold text-cyan-300">{versionLabel}</span>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">Company Name</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block text-xs text-slate-300 mb-1">
                System Tagline
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Auto-Logout (min)</label>
              <input
                type="number"
                min={5}
                max={240}
                disabled={!isAdmin}
                value={autoLogoutMinutes}
                onChange={(e) => setAutoLogoutMinutes(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-cyan-500/30 text-xs text-white disabled:opacity-60 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Company WhatsApp Number (for Delivery Done Reports)
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={companyWhatsappNumber}
              onChange={(e) => setCompanyWhatsappNumber(e.target.value)}
              placeholder="+8801711000000"
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#040E28] border border-emerald-500/35 text-xs font-mono text-emerald-200 disabled:opacity-60"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={notifyWhatsapp}
                  onChange={(e) => setNotifyWhatsapp(e.target.checked)}
                  className="rounded border-cyan-500/40 bg-[#040E28] text-cyan-500"
                />
                <span>WhatsApp</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={notifySms}
                  onChange={(e) => setNotifySms(e.target.checked)}
                  className="rounded border-cyan-500/40 bg-[#040E28] text-cyan-500"
                />
                <span>SMS</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={notifyEmail}
                  onChange={(e) => setNotifyEmail(e.target.checked)}
                  className="rounded border-cyan-500/40 bg-[#040E28] text-cyan-500"
                />
                <span>Email</span>
              </label>
            </div>
            {isAdmin && (
              confirmClearData ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearData(false);
                      onResetSampleData();
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-rose-600 text-xs font-bold text-white hover:bg-rose-500 inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Confirm Clear All?</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearData(false)}
                    className="min-h-[40px] px-3 rounded-xl holo-panel text-xs text-slate-300 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearData(true)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs font-semibold text-rose-200 hover:text-white inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Clear All Data (Fresh Entry)</span>
                </button>
              )
            )}
          </div>
        </div>
      </form>

      {saveMsg && (
        <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200">
          {saveMsg}
        </div>
      )}

      {/* APK, MySQL & cPanel Deliverables Pack */}
      <div className="holo-card-elevated rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <FileCode2 className="h-5 w-5 text-cyan-400" />
              <span>Android APK, MySQL Schema & cPanel Backend Pack</span>
            </h2>
            <p className="text-xs text-slate-400">
              Production source artifacts for standalone Android APK build & cPanel MySQL hosting
            </p>
          </div>
          <button
            type="button"
            onClick={downloadArtifact}
            className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-semibold text-white inline-flex items-center gap-2"
          >
            <Download className="h-4 w-4" />
            <span>Download {selectedArtifact.filename}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {DELIVERABLE_ARTIFACTS.map((art) => (
            <button
              key={art.id}
              type="button"
              onClick={() => setSelectedArtifactId(art.id)}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition-colors ${
                selectedArtifact.id === art.id
                  ? 'bg-blue-600 text-white'
                  : 'holo-panel text-slate-300 hover:text-white'
              }`}
            >
              {art.title}
            </button>
          ))}
        </div>

        <pre className="rounded-2xl bg-[#020714] border border-cyan-500/20 p-4 text-[11px] font-mono text-cyan-100 overflow-x-auto max-h-72">
          {selectedArtifact.content}
        </pre>
      </div>

      {/* Admin Security Audit & Login Activity */}
      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="holo-panel rounded-2xl p-4 space-y-2.5">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>Login Activity Log</span>
            </h3>
            <div className="space-y-1.5 max-h-52 overflow-y-auto text-xs">
              {loginActivity.length === 0 ? (
                <p className="text-slate-400 py-2">No login activity recorded yet.</p>
              ) : (
                loginActivity.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between py-1.5 border-b border-cyan-500/10"
                  >
                    <div>
                      <span className="font-mono text-white">{l.username}</span> ·{' '}
                      <span className="text-slate-400">{l.deviceLabel}</span>
                    </div>
                    <span
                      className={
                        l.status === 'Success' ? 'text-emerald-300' : 'text-rose-300'
                      }
                    >
                      {l.status} · {formatDateTimeBD(l.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="holo-panel rounded-2xl p-4 space-y-2.5">
            <h3 className="text-sm font-bold text-white">System Audit Logs</h3>
            <div className="space-y-1.5 max-h-52 overflow-y-auto text-xs">
              {auditLogs.length === 0 ? (
                <p className="text-slate-400 py-2">No audit events recorded yet.</p>
              ) : (
                auditLogs.map((a) => (
                  <div
                    key={a.id}
                    className="py-1.5 border-b border-cyan-500/10 space-y-0.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-cyan-300 font-semibold">
                        {a.action}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {formatDateTimeBD(a.timestamp)}
                      </span>
                    </div>
                    <p className="text-slate-300">
                      {a.actorName}: {a.details}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
