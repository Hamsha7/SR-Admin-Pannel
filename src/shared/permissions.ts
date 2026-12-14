import type { Role } from './constants';

export const PERMISSIONS = [
  'catalog.write',      // product content, categories, attributes
  'catalog.price',      // price, MRP, discount, offers
  'inventory.write',
  'media.write',
  'cms.write',
  'promotions.write',   // coupons & offers
  'notifications.send',
  'reviews.moderate',
  'orders.write',
  'settings.write',
  'users.manage',
  'audit.read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ALL,
  admin: ALL,
  catalog_editor: ['catalog.write', 'catalog.price', 'inventory.write', 'media.write', 'promotions.write', 'reviews.moderate'],
  // A content editor can write copy, media and app pages but can NOT change prices.
  content_editor: ['catalog.write', 'media.write', 'cms.write', 'notifications.send'],
  support: ['orders.write', 'reviews.moderate'],
  viewer: [],
};

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Admin',
  catalog_editor: 'Catalog editor',
  content_editor: 'Content editor',
  support: 'Support',
  viewer: 'Viewer',
};
