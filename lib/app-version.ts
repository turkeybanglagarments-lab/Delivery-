import { useSyncExternalStore } from 'react';

export const WEB_APP_VERSION = '1.0.2';

interface AndroidBridge {
  getVersionName?: () => string;
  getVersionCode?: () => number;
}

export interface ClientAppVersionInfo {
  isAndroidApk: boolean;
  versionName: string;
  versionCode: number | null;
  displayLabel: string;
}

export function getClientAppVersion(fallbackWebVersion = WEB_APP_VERSION): ClientAppVersionInfo {
  const cleanFallback = fallbackWebVersion.replace(/-android-ready$/, '');

  if (typeof window !== 'undefined') {
    const win = window as Window & { TBAndroidBridge?: AndroidBridge };
    if (win.TBAndroidBridge?.getVersionName) {
      try {
        const vName = win.TBAndroidBridge.getVersionName();
        const vCode = win.TBAndroidBridge.getVersionCode
          ? win.TBAndroidBridge.getVersionCode()
          : null;
        if (vName) {
          return {
            isAndroidApk: true,
            versionName: vName,
            versionCode: vCode,
            displayLabel: vCode ? `APK v${vName} (Build ${vCode})` : `APK v${vName}`,
          };
        }
      } catch {
        // Fallback to userAgent / web version
      }
    }

    const uaMatch = navigator.userAgent.match(/TBDeliveryAPK\/([^\s+]+)(?:\+(\d+))?/);
    if (uaMatch) {
      const vName = uaMatch[1];
      const vCode = uaMatch[2] ? Number(uaMatch[2]) : null;
      return {
        isAndroidApk: true,
        versionName: vName,
        versionCode: vCode,
        displayLabel: vCode ? `APK v${vName} (Build ${vCode})` : `APK v${vName}`,
      };
    }
  }

  return {
    isAndroidApk: false,
    versionName: cleanFallback,
    versionCode: null,
    displayLabel: `v${cleanFallback}`,
  };
}

const emptySubscribe = () => () => {};

export function useClientAppVersionLabel(fallbackWebVersion = WEB_APP_VERSION): string {
  const cleanFallback = fallbackWebVersion.replace(/-android-ready$/, '');
  return useSyncExternalStore(
    emptySubscribe,
    () => getClientAppVersion(cleanFallback).displayLabel,
    () => `v${cleanFallback}`
  );
}
