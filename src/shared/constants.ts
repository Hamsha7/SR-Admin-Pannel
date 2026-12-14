export const DEPARTMENTS = ['women', 'men', 'kids'] as const;
export type DepartmentKey = (typeof DEPARTMENTS)[number];

/** The app's current Product.category enum. Categories are data, but these keys must keep working. */
export const APP_CATEGORY_KEYS = [
  'bras', 'panties', 'silk-slips', 'nightwear', 'loungewear', 'men-shirts', 'men-trousers', 'men-innerwear', 'kids',
] as const;

export const BADGE_TONES = ['dark', 'crimson', 'gold', 'sand'] as const;
export type BadgeTone = (typeof BADGE_TONES)[number];

export const PRODUCT_STATUSES = ['draft', 'scheduled', 'published', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const MEDIA_ROLES = ['main', 'front', 'back', 'angle', 'detail', 'fit', 'showcase'] as const;
export type MediaRole = (typeof MEDIA_ROLES)[number];

export const VIDEO_PLACEMENTS = ['home_featured', 'new_in', 'seasonal_offer', 'product_page'] as const;
export const VIDEO_PLACEMENT_LABELS: Record<(typeof VIDEO_PLACEMENTS)[number], string> = {
  home_featured: 'Home Page Featured',
  new_in: 'New In',
  seasonal_offer: 'Seasonal Offer',
  product_page: 'Product page',
};

export const PAGES = ['home', 'explore', 'new_in', 'offers', 'women', 'men', 'kids', 'search'] as const;
export type PageKey = (typeof PAGES)[number];
export const PAGE_LABELS: Record<PageKey, string> = {
  home: 'Home', explore: 'Explore', new_in: 'New In', offers: 'Offers', women: 'Women', men: 'Men', kids: 'Kids', search: 'Search',
};

export const SECTION_TYPES = [
  'hero', 'banner', 'split_banner', 'story', 'category_tile', 'circle', 'product_rail', 'video_reel', 'countdown',
  'edit_list', 'gifting', 'filter_chip', 'highlight',
] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

export const ORDER_STATUSES = [
  'ATELIER DISPATCH PREP', 'VALET EN ROUTE', 'DELIVERED', 'CANCELLED', 'EXCHANGE REQUESTED',
] as const;

export const NOTIFICATION_CATEGORIES = ['OFFERS', 'NEW IN', 'ORDERS', 'PERSONAL'] as const;
export const TAG_TONES = ['sand', 'dark', 'blush', 'light'] as const;
export const AUDIENCES = ['all', 'women', 'men', 'kids'] as const;

export const ROLES = ['owner', 'admin', 'catalog_editor', 'content_editor', 'support', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const IMAGE_RULES = {
  mimes: ['image/jpeg', 'image/png', 'image/webp'],
  maxBytes: 10 * 1024 * 1024,
  minShortSide: 1200,
  recommendedRatio: '4:5',
};
export const VIDEO_RULES = {
  mimes: ['video/mp4', 'video/quicktime'],
  maxBytes: 100 * 1024 * 1024,
  recommendedMaxSec: 60,
};
