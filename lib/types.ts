export type Language = 'en' | 'bn';

export type UserRole =
  | 'Super Admin'
  | 'Admin'
  | 'Manager'
  | 'Delivery Manager'
  | 'Accounts Officer'
  | 'Delivery Person';

export type DeliveryStatus =
  | 'New'
  | 'Confirmed'
  | 'Preparing'
  | 'Packed'
  | 'Assigned'
  | 'Picked Up'
  | 'In Transit'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Partial Delivery'
  | 'Delivery Failed'
  | 'Cancelled'
  | 'Return Initiated'
  | 'Return In Transit'
  | 'Returned to Branch'
  | 'Reshipment';

export type PaymentMethod =
  | 'Cash'
  | 'Bank'
  | 'bKash'
  | 'Nagad'
  | 'Rocket'
  | 'Card'
  | 'Bangla QR';

export type FailedReason =
  | 'Customer Not Available'
  | 'Phone Not Reachable'
  | 'Wrong Address'
  | 'Customer Refused'
  | 'Payment Issue'
  | 'Product Damaged'
  | 'Courier Delay'
  | 'Other';

export interface Branch {
  id: string;
  code: string;
  name: string;
  nameBn: string;
  city: string;
  zone: string;
  active: boolean;
}

export interface UserAccount {
  id: string;
  username: string;
  email: string;
  mobile: string;
  fullName: string;
  role: UserRole;
  branchId: string;
  branchName: string;
  active: boolean;
  biometricEnrolled?: boolean;
  lastLoginAt?: string;
}

export interface PackageItem {
  id: string;
  packageNumber: string;
  weightKg: number;
  dimensionsCm: string;
  quantity: number;
}

export interface Shipment {
  id: string;
  shipmentNumber: string;
  orderId: string;
  courierId: string;
  courierName: string;
  riderId?: string;
  riderName?: string;
  trackingNumber: string;
  shipmentDate: string;
  expectedDeliveryDate: string;
  status: DeliveryStatus;
  isPartial: boolean;
  packages: PackageItem[];
  trackingUrl?: string;
}

export interface DeliveryStatusHistoryItem {
  id: string;
  orderId: string;
  previousStatus: DeliveryStatus | null;
  newStatus: DeliveryStatus;
  timestamp: string;
  updatedBy: string;
  updatedByRole: UserRole;
  remarks: string;
  location?: string;
}

export interface ProofOfDelivery {
  id: string;
  orderId: string;
  shipmentId?: string;
  receiverName: string;
  receiverMobile: string;
  deliveredQuantity: number;
  deliveredAt: string;
  gpsLocation?: string;
  paymentCollected: number;
  paymentMethod: PaymentMethod;
  signatureDataUrl?: string;
  photoDataUrl?: string;
  remarks: string;
  submittedBy: string;
}

export interface CustomerLocation {
  lat: number;
  lng: number;
  accuracyMeters?: number;
  source: 'Customer Live GPS' | 'Courier/Rider Pin' | 'Map Pin' | 'Address Geocode';
  sharedAt: string;
  liveSharingEnabled?: boolean;
  shareNote?: string;
}

export interface DeliveryOrder {
  id: string;
  deliveryOrderId: string;
  salesInvoiceNumber: string;
  referenceOrderNo: string;
  onlineOrderId?: string;
  customerName: string;
  customerCode: string;
  customerMobile: string;
  whatsappNumber?: string;
  deliveryAddress: string;
  areaZone: string;
  customerLocation?: CustomerLocation;
  branchId: string;
  branchName: string;
  productName: string;
  productCode: string;
  quantity: number;
  unit: string;
  orderAmount: number;
  paidAmount: number;
  dueAmount: number;
  codAmount: number;
  deliveryCharge: number;
  actualCourierCost: number;
  deliveryMethod: 'Own Rider' | 'Courier' | 'Pickup';
  courierId?: string;
  courierName: string;
  riderId?: string;
  riderName?: string;
  trackingNumber: string;
  expectedDeliveryDate: string;
  createdAt: string;
  updatedAt: string;
  status: DeliveryStatus;
  remarks: string;
  isDelayed?: boolean;
  isSampleData?: boolean;
  shipments: Shipment[];
  statusHistory: DeliveryStatusHistoryItem[];
  proofOfDelivery?: ProofOfDelivery;
}

export interface RiderLocation {
  lat: number;
  lng: number;
  accuracyMeters?: number;
  speedKmh?: number;
  source: 'Rider Live GPS' | 'Dispatch Pin' | 'Address Geocode';
  updatedAt: string;
  liveTrackingEnabled: boolean;
  note?: string;
}

export interface Rider {
  id: string;
  employeeId: string;
  name: string;
  mobile: string;
  whatsappNumber: string;
  branchId: string;
  branchName: string;
  assignedArea: string;
  vehicleType: 'Motorbike' | 'Delivery Van' | 'Covered Truck' | 'Cycle';
  vehicleNumber: string;
  licenseNumber: string;
  active: boolean;
  totalDelivered: number;
  codCollectedToday: number;
  currentLocation?: RiderLocation;
}

export interface CourierCompany {
  id: string;
  name: string;
  code: string;
  apiBaseUrl: string;
  hasApiKey: boolean;
  hasApiSecret: boolean;
  maskedKey?: string;
  trackingUrlTemplate: string;
  serviceArea: string;
  deliveryCharge: number;
  codChargePercent: number;
  returnCharge: number;
  pickupCharge: number;
  active: boolean;
  branches: string[];
  integrationMode: 'API' | 'Manual & Tracking URL';
}

export interface DeliveryChargeRule {
  id: string;
  ruleName: string;
  areaZone: string;
  branchName: string;
  courierName: string;
  chargeType: 'Area' | 'Zone' | 'Branch' | 'Courier' | 'Weight' | 'Quantity' | 'Distance' | 'Fixed';
  customerCharge: number;
  actualCourierCharge: number;
  extraCost: number;
  returnCharge: number;
  weightLimitKg: number;
  updatedAt: string;
  updatedBy: string;
}

export interface CodCollection {
  id: string;
  receiptNumber: string;
  orderId: string;
  deliveryOrderId: string;
  customerName: string;
  collectedByType: 'Rider' | 'Courier';
  collectedByName: string;
  branchName: string;
  expectedCod: number;
  collectedAmount: number;
  paymentMethod: PaymentMethod;
  courierCharge: number;
  returnCharge: number;
  otherCharges: number;
  expectedSettlement: number;
  actualSettlement: number;
  difference: number;
  status: 'Collected' | 'Settlement Pending' | 'Settlement Verified';
  verifiedBy?: string;
  verifiedAt?: string;
  createdAt: string;
  remarks: string;
}

export interface ReturnOrder {
  id: string;
  returnNumber: string;
  orderId: string;
  deliveryOrderId: string;
  customerName: string;
  branchName: string;
  reason: FailedReason;
  returnQuantity: number;
  condition: 'Intact' | 'Opened' | 'Damaged' | 'Defective';
  status:
    | 'Delivery Failed'
    | 'Return Initiated'
    | 'Return In Transit'
    | 'Returned to Branch'
    | 'Inspected'
    | 'Reshipment'
    | 'Refunded';
  inspectionResult?: 'Approved for Restock' | 'Damaged / Scrap' | 'Repair Required';
  approvedBy?: string;
  inventoryRestocked: boolean;
  paymentAdjusted: boolean;
  remarks: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  event: string;
  titleEn: string;
  titleBn: string;
  messageEn: string;
  messageBn: string;
  channel: 'In-App' | 'Push' | 'WhatsApp' | 'SMS' | 'Email';
  orderId?: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorName: string;
  actorRole: UserRole;
  branchName: string;
  details: string;
  timestamp: string;
}

export interface LoginActivityEntry {
  id: string;
  username: string;
  role: UserRole;
  deviceLabel: string;
  status: 'Success' | 'Failed' | 'Locked';
  timestamp: string;
}

export interface AppSettings {
  companyName: string;
  tagline: string;
  defaultBranchId: string;
  defaultLanguage: Language;
  animationQuality: 'High' | 'Balanced' | 'Low';
  reducedMotion: boolean;
  autoLogoutMinutes: number;
  lastSyncTime: string;
  syncIntervalMinutes: number;
  autoSyncOnReconnect: boolean;
  notifyWhatsappEnabled: boolean;
  companyWhatsappNumber: string;
  notifySmsEnabled: boolean;
  notifyEmailEnabled: boolean;
  googleMapsConfigured: boolean;
  appVersion: string;
  sampleDataMode: boolean;
}

export interface SyncQueueItem {
  id: string;
  transactionId: string;
  type: 'STATUS_UPDATE' | 'COD_COLLECTION' | 'PROOF_OF_DELIVERY' | 'RETURN_ENTRY' | 'NEW_ORDER';
  payload: Record<string, unknown>;
  status: 'Pending' | 'Syncing' | 'Synced' | 'Failed';
  attempts: number;
  lastError?: string;
  createdAt: string;
}
