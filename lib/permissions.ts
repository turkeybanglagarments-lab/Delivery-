import { DeliveryStatus, UserRole } from './types';

export type AppModule =
  | 'dashboard'
  | 'orders'
  | 'create_order'
  | 'update_status'
  | 'shipments'
  | 'tracking'
  | 'proof'
  | 'riders'
  | 'couriers'
  | 'cod'
  | 'charges'
  | 'returns'
  | 'reports'
  | 'notifications'
  | 'settings'
  | 'audit';

export const ROLE_PERMISSIONS: Record<UserRole, AppModule[]> = {
  'Super Admin': [
    'dashboard',
    'orders',
    'create_order',
    'update_status',
    'shipments',
    'tracking',
    'proof',
    'riders',
    'couriers',
    'cod',
    'charges',
    'returns',
    'reports',
    'notifications',
    'settings',
    'audit',
  ],
  Admin: [
    'dashboard',
    'orders',
    'create_order',
    'update_status',
    'shipments',
    'tracking',
    'proof',
    'riders',
    'couriers',
    'cod',
    'charges',
    'returns',
    'reports',
    'notifications',
    'settings',
    'audit',
  ],
  Manager: [
    'dashboard',
    'orders',
    'create_order',
    'update_status',
    'shipments',
    'tracking',
    'proof',
    'riders',
    'couriers',
    'cod',
    'charges',
    'returns',
    'reports',
    'notifications',
  ],
  'Delivery Manager': [
    'dashboard',
    'orders',
    'create_order',
    'update_status',
    'shipments',
    'tracking',
    'proof',
    'riders',
    'couriers',
    'returns',
    'reports',
    'notifications',
  ],
  'Accounts Officer': [
    'dashboard',
    'orders',
    'tracking',
    'cod',
    'charges',
    'returns',
    'reports',
    'notifications',
  ],
  'Delivery Person': [
    'dashboard',
    'orders',
    'update_status',
    'tracking',
    'proof',
    'cod',
    'returns',
    'notifications',
  ],
};

export function hasModuleAccess(role: UserRole, module: AppModule): boolean {
  return ROLE_PERMISSIONS[role]?.includes(module) ?? false;
}

export const RIDER_ALLOWED_STATUSES: DeliveryStatus[] = [
  'Picked Up',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Partial Delivery',
  'Delivery Failed',
  'Return Initiated',
];

export const ALL_DELIVERY_STATUSES: DeliveryStatus[] = [
  'New',
  'Confirmed',
  'Preparing',
  'Packed',
  'Assigned',
  'Picked Up',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Partial Delivery',
  'Delivery Failed',
  'Cancelled',
  'Return Initiated',
  'Return In Transit',
  'Returned to Branch',
  'Reshipment',
];

export function canTransitionStatus(
  role: UserRole,
  nextStatus: DeliveryStatus
): boolean {
  if (role === 'Super Admin' || role === 'Admin' || role === 'Manager' || role === 'Delivery Manager') {
    return true;
  }
  if (role === 'Delivery Person') {
    return RIDER_ALLOWED_STATUSES.includes(nextStatus);
  }
  return false;
}
