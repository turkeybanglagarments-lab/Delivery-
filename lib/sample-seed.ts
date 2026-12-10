import {
  AppSettings,
  AuditLogEntry,
  Branch,
  CodCollection,
  CourierCompany,
  DeliveryChargeRule,
  DeliveryOrder,
  LoginActivityEntry,
  NotificationItem,
  ReturnOrder,
  Rider,
  UserAccount,
} from './types';

export interface StoredUserRecord extends UserAccount {
  passwordHash: string;
  passwordSalt: string;
}

export interface StoredCourierRecord extends CourierCompany {
  apiKeyEncrypted?: string;
  apiSecretEncrypted?: string;
}

export interface TbgDatabase {
  bootstrapped: boolean;
  branches: Branch[];
  users: StoredUserRecord[];
  orders: DeliveryOrder[];
  riders: Rider[];
  couriers: StoredCourierRecord[];
  chargeRules: DeliveryChargeRule[];
  codCollections: CodCollection[];
  returns: ReturnOrder[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  loginActivity: LoginActivityEntry[];
  processedSyncTxIds: string[];
  settings: AppSettings;
}

export function getDefaultBranches(): Branch[] {
  return [
    {
      id: 'br-dhaka',
      code: 'DHK-01',
      name: 'Dhaka Branch',
      nameBn: 'ঢাকা শাখা',
      city: 'Dhaka',
      zone: 'Dhaka Metro',
      active: true,
    },
    {
      id: 'br-gazipur',
      code: 'GAZ-02',
      name: 'Gazipur Factory Hub',
      nameBn: 'গাজীপুর ফ্যাক্টরি হাব',
      city: 'Gazipur',
      zone: 'Dhaka Division',
      active: true,
    },
    {
      id: 'br-ctg',
      code: 'CTG-03',
      name: 'Chattogram Branch',
      nameBn: 'চট্টগ্রাম শাখা',
      city: 'Chattogram',
      zone: 'Chattogram Metro',
      active: true,
    },
    {
      id: 'br-narayanganj',
      code: 'NRG-04',
      name: 'Narayanganj Wholesale Hub',
      nameBn: 'নারায়ণগঞ্জ হাব',
      city: 'Narayanganj',
      zone: 'Dhaka Division',
      active: true,
    },
  ];
}

export function createCleanEmptyDb(): TbgDatabase {
  const settings: AppSettings = {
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
    companyWhatsappNumber: '+8801711000000',
    notifySmsEnabled: true,
    notifyEmailEnabled: false,
    googleMapsConfigured: false,
    appVersion: '1.0.2',
    sampleDataMode: false,
  };

  return {
    bootstrapped: false,
    branches: getDefaultBranches(),
    users: [],
    orders: [],
    riders: [],
    couriers: [],
    chargeRules: [],
    codCollections: [],
    returns: [],
    notifications: [],
    auditLogs: [],
    loginActivity: [],
    processedSyncTxIds: [],
    settings,
  };
}

export function createInitialSampleDb(): TbgDatabase {
  return createCleanEmptyDb();
}
