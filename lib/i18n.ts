import { Language } from './types';

export function formatBDT(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `৳ ${num.toLocaleString('en-IN')}`;
}

export function formatDateBD(isoOrDate: string): string {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(d);
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  return `${day}-${month}-${year}`;
}

export function formatDateTimeBD(isoOrDate: string): string {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  const dateStr = formatDateBD(isoOrDate);
  const timeStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${dateStr}, ${timeStr}`;
}

const dict = {
  en: {
    appName: 'Delivery Management',
    companyName: 'Turkey Bangla Garments Ltd.',
    tagline: 'Smarter Delivery. Stronger Business.',
    hello: 'Hello',
    home: 'Home',
    orders: 'Orders',
    tracking: 'Tracking',
    reports: 'Reports',
    settings: 'Settings',
    more: 'More',
    proof: 'Proof',
    totalDelivery: 'Total Delivery',
    delivered: 'Delivered',
    pending: 'Pending',
    inTransit: 'In Transit',
    returns: 'Returns',
    codCollection: 'COD Collection',
    todaysDeliveries: "Today's Deliveries",
    confirmed: 'Confirmed',
    assigned: 'Assigned',
    outForDelivery: 'Out for Delivery',
    failedDelivery: 'Failed Delivery',
    settlementPending: 'Courier Settlement Pending',
    deliveryOrders: 'Delivery Orders',
    searchOrder: 'Search Order, Invoice, Tracking, Mobile...',
    all: 'All',
    shipmentTracking: 'Shipment Tracking',
    deliveryProof: 'Delivery Proof',
    deliveredSuccessfully: 'Delivered Successfully!',
    save: 'Save',
    share: 'Share',
    deliveryPerformance: 'Delivery Performance',
    courierPerformance: 'Courier Performance',
    today: 'Today',
    days7: '7 Days',
    days30: '30 Days',
    sampleDataBadge: 'Sample Data · Dev Mode',
    standaloneBadge: 'Standalone System',
    offlineMode: 'Offline Mode',
    onlineMode: 'Online · Synced',
    syncNow: 'Sync Now',
    loginTitle: 'Sign In to Logistics Control',
    usernameLabel: 'Username / Email / Mobile',
    passwordLabel: 'Password',
    rememberDevice: 'Remember Device',
    loginBtn: 'Sign In',
    biometricBtn: 'Biometric Quick Unlock',
    forgotPassword: 'Forgot Password?',
    customerPortalBtn: 'Customer Tracking Portal',
    newOrder: 'New Delivery Order',
    riders: 'Rider Management',
    couriers: 'Courier Services',
    codSettlement: 'COD & Settlements',
    deliveryCharges: 'Delivery Charges',
    returnManagement: 'Returns & Inspection',
    notifications: 'Notification Center',
    offlineSync: 'Offline Sync Queue',
    deploymentPack: 'APK, MySQL & cPanel Pack',
  },
  bn: {
    appName: 'ডেলিভারি ম্যানেজমেন্ট',
    companyName: 'টার্কি বাংলা গার্মেন্টস লিমিটেড',
    tagline: 'স্মার্ট ডেলিভারি। শক্তিশালী ব্যবসা।',
    hello: 'স্বাগতম',
    home: 'হোম',
    orders: 'অর্ডার',
    tracking: 'ট্র্যাকিং',
    reports: 'রিপোর্ট',
    settings: 'সেটিংস',
    more: 'আরও',
    proof: 'প্রমাণ',
    totalDelivery: 'মোট ডেলিভারি',
    delivered: 'ডেলিভার্ড',
    pending: 'পেন্ডিং',
    inTransit: 'ইন ট্রানজিট',
    returns: 'রিটার্ন',
    codCollection: 'সিওডি সংগ্রহ',
    todaysDeliveries: 'আজকের ডেলিভারি',
    confirmed: 'নিশ্চিত',
    assigned: 'নির্ধারিত',
    outForDelivery: 'ডেলিভারির পথে',
    failedDelivery: 'ব্যর্থ ডেলিভারি',
    settlementPending: 'কুরিয়ার সেটেলমেন্ট বাকি',
    deliveryOrders: 'ডেলিভারি অর্ডার',
    searchOrder: 'অর্ডার, ইনভয়েস, ট্র্যাকিং, মোবাইল খুঁজুন...',
    all: 'সব',
    shipmentTracking: 'শিপমেন্ট ট্র্যাকিং',
    deliveryProof: 'ডেলিভারি প্রমাণ (POD)',
    deliveredSuccessfully: 'সফলভাবে ডেলিভারি সম্পন্ন!',
    save: 'সংরক্ষণ করুন',
    share: 'শেয়ার করুন',
    deliveryPerformance: 'ডেলিভারি পারফরম্যান্স',
    courierPerformance: 'কুরিয়ার পারফরম্যান্স',
    today: 'আজ',
    days7: '৭ দিন',
    days30: '৩০ দিন',
    sampleDataBadge: 'স্যাম্পল ডেটা · ডেভ মোড',
    standaloneBadge: 'স্বতন্ত্র সিস্টেম',
    offlineMode: 'অফলাইন মোড',
    onlineMode: 'অনলাইন · সিঙ্কড',
    syncNow: 'সিঙ্ক করুন',
    loginTitle: 'লজিস্টিকস কন্ট্রোলে সাইন ইন',
    usernameLabel: 'ইউজারনেম / ইমেইল / মোবাইল',
    passwordLabel: 'পাসওয়ার্ড',
    rememberDevice: 'ডিভাইস মনে রাখুন',
    loginBtn: 'সাইন ইন',
    biometricBtn: 'বায়োমেট্রিক আনলক',
    forgotPassword: 'পাসওয়ার্ড ভুলে গেছেন?',
    customerPortalBtn: 'কাস্টমার ট্র্যাকিং পোর্টাল',
    newOrder: 'নতুন ডেলিভারি অর্ডার',
    riders: 'রাইডার ব্যবস্থাপনা',
    couriers: 'কুরিয়ার সার্ভিস',
    codSettlement: 'সিওডি ও সেটেলমেন্ট',
    deliveryCharges: 'ডেলিভারি চার্জ',
    returnManagement: 'রিটার্ন ও পরিদর্শন',
    notifications: 'নোটিফিকেশন সেন্টার',
    offlineSync: 'অফলাইন সিঙ্ক কিউ',
    deploymentPack: 'এপিকে, মাইএসকিউএল ও সিপ্যানেল',
  },
} as const;

export type TranslationKey = keyof typeof dict.en;

export function t(lang: Language, key: TranslationKey): string {
  return dict[lang]?.[key] ?? dict.en[key];
}
