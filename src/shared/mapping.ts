/**
 * Maps database rows to the mobile app's `Product` type (a superset, so today's app components keep working).
 * Pure functions: unit-tested in tests/mapping.test.ts.
 */
import type { BadgeTone } from './constants';

export type UrlFor = (bucket: string, path: string, size?: 'thumb' | 'card' | 'full' | 'original') => string;

export interface BundleMedia {
  bucket: string;
  path: string;
  kind: 'image' | 'video';
  role: string;
  colorId: string | null;
  sortOrder: number;
  durationSec: number | null;
  aspectRatio: string | null;
  posterBucket: string | null;
  posterPath: string | null;
  autoplayMuted: boolean;
  loop: boolean;
  altText: string | null;
}

export interface ProductBundle {
  id: string;
  slug: string;
  styleCode: string;
  brand: string;
  title: string;
  subtitle: string | null;
  departmentKey: string;
  appCategoryKey: string;
  appSubcategory: string | null;
  description: string;
  fabricType: string;
  compositionCare: string;
  highlights: string[];
  fabricStory?: string;
  careRituals?: string;
  deliveryNote?: string;
  fitNote?: string;
  extraSections?: { title: string; body: string }[];
  /** Shared headings + defaults from store settings. */
  pdp?: { titleDescription: string; titleFabric: string; titleCare: string; titleDelivery: string; defaultDeliveryNote: string; defaultFitNote: string };
  price: number;
  mrp: number;
  discountPercent: number;
  badgeText: string | null;
  badgeTone: BadgeTone | null;
  ratingAvg: number | string;
  reviewCount: number;
  recommendPercent: number | null;
  sizes: string[];
  popularSize: string | null;
  searchTags: string[];
  isNew: boolean;
  isOffer: boolean;
  isBestseller: boolean;
  isFeatured: boolean;
  updatedAt: Date | string;
  returnRule: { type: string; windowDays: number | null; customerText: string; exchangeAllowed: boolean } | null;
  colors: { id: string; name: string; hex: string; sortOrder: number; isDefault: boolean }[];
  variants: { sku: string; colorId: string; size: string; stockQty: number; lowStockThreshold: number; isActive: boolean }[];
  media: BundleMedia[];
  attributes: { label: string; value: unknown }[];
  relatedSlugs: string[];
}

export interface AppProduct {
  id: string;
  brand: string;
  title: string;
  subtitle?: string;
  category: string;
  department: string;
  subcategory: string;
  price: number;
  originalPrice?: number;
  discountPercent?: number;
  badge?: string;
  badgeTone?: BadgeTone;
  rating: number;
  reviewCount: number;
  recommendPercent?: number;
  image: { uri: string } | null;
  gallery?: { uri: string }[];
  /** `images`: this colour's own photo set (front first). The app swaps the gallery to it when the colour is tapped. */
  colors: { name: string; hex: string; images: { uri: string }[]; isDefault: boolean }[];
  sizes: string[];
  popularSize?: string;
  fabric: string;
  highlights: string[];
  description: string;
  isNew?: boolean;
  isOffer?: boolean;
  isBestseller?: boolean;
  stockLeft?: number;
  // new optional fields (today's app ignores them)
  styleCode: string;
  compositionCare: string;
  fabricStory: string;
  careRituals: string;
  deliveryNote: string;
  /** Fit Intelligence text; `{size}` is replaced in the app by the selected size. */
  fitNote: string;
  /** The "Atelier Specifications" accordions, in display order. */
  specifications: { key: string; title: string; body: string; bullets: string[] }[];
  attributes: Record<string, string>;
  returnRule: { type: string; windowDays: number | null; text: string; exchangeAllowed: boolean } | null;
  mediaByColor: Record<string, { uri: string; role: string }[]>;
  videos: { uri: string; posterUri?: string; durationSec?: number; aspectRatio?: string; autoplayMuted: boolean; loop: boolean; role: string; colorName?: string }[];
  variants: { sku: string; color: string; size: string; stock: number }[];
  soldOut: { color: string; size: string }[];
  isFeatured: boolean;
  searchTags: string[];
  relatedIds: string[];
  updatedAt: string;
}

const ROLE_ORDER: Record<string, number> = { main: 0, front: 1, angle: 2, back: 3, detail: 4, fit: 5, showcase: 6 };

function byRoleThenSort(a: BundleMedia, b: BundleMedia) {
  return (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) || a.sortOrder - b.sortOrder;
}

function attrToString(v: unknown): string {
  if (Array.isArray(v)) return v.join(', ');
  return v === null || v === undefined ? '' : String(v);
}

/** `stockLeft`: min stock of active, in-stock variants, only when it's at or under that variant's threshold. */
export function computeStockLeft(variants: ProductBundle['variants']): number | undefined {
  const active = variants.filter((v) => v.isActive && v.stockQty > 0);
  if (active.length === 0) return undefined;
  const low = active.filter((v) => v.stockQty <= v.lowStockThreshold);
  if (low.length === 0) return undefined;
  return Math.min(...low.map((v) => v.stockQty));
}

export function toAppProduct(b: ProductBundle, urlFor: UrlFor): AppProduct {
  const colors = [...b.colors].sort((x, y) => x.sortOrder - y.sortOrder);
  const colorName = new Map(colors.map((c) => [c.id, c.name]));
  const defaultColor = colors.find((c) => c.isDefault) ?? colors[0];
  const images = b.media.filter((m) => m.kind === 'image').sort(byRoleThenSort);
  const main = images.find((m) => m.role === 'main') ?? images[0];

  const galleryMedia = images.filter((m) => m.colorId === null || m.colorId === defaultColor?.id);
  const gallery = galleryMedia.map((m) => ({ uri: urlFor(m.bucket, m.path, 'full') }));

  const mediaByColor: AppProduct['mediaByColor'] = {};
  for (const c of colors) {
    const list = images.filter((m) => m.colorId === c.id);
    if (list.length) mediaByColor[c.name] = list.map((m) => ({ uri: urlFor(m.bucket, m.path, 'full'), role: m.role }));
  }

  const videos = b.media
    .filter((m) => m.kind === 'video')
    .sort((x, y) => x.sortOrder - y.sortOrder)
    .map((m) => ({
      uri: urlFor(m.bucket, m.path),
      posterUri: m.posterPath && m.posterBucket ? urlFor(m.posterBucket, m.posterPath, 'card') : undefined,
      durationSec: m.durationSec === null ? undefined : Number(m.durationSec),
      aspectRatio: m.aspectRatio ?? undefined,
      autoplayMuted: m.autoplayMuted,
      loop: m.loop,
      role: m.role,
      colorName: m.colorId ? colorName.get(m.colorId) : undefined,
    }));

  const activeVariants = b.variants.filter((v) => v.isActive);
  const attributes: Record<string, string> = {};
  for (const a of b.attributes) attributes[a.label] = attrToString(a.value);

  const hasDiscount = b.mrp > b.price;
  const pdp = b.pdp ?? {
    titleDescription: 'Atelier Description & Design Notes', titleFabric: 'Fabric, Traceability & Craft',
    titleCare: 'Preservation & Care Rituals', titleDelivery: 'Complimentary Delivery & Doorstep Fitting', defaultDeliveryNote: '', defaultFitNote: '',
  };
  const fabricBody = [b.fabricStory, b.compositionCare].map((x) => (x ?? '').trim()).filter(Boolean).join('\n');
  const deliveryNote = (b.deliveryNote ?? '').trim() || pdp.defaultDeliveryNote;
  const specifications = [
    { key: 'desc', title: pdp.titleDescription, body: b.description, bullets: b.highlights },
    { key: 'fabric', title: pdp.titleFabric, body: fabricBody, bullets: [] as string[] },
    { key: 'care', title: pdp.titleCare, body: (b.careRituals ?? '').trim(), bullets: [] as string[] },
    { key: 'delivery', title: pdp.titleDelivery, body: deliveryNote, bullets: [] as string[] },
    ...(b.extraSections ?? []).map((x, i) => ({ key: `extra-${i + 1}`, title: x.title, body: x.body, bullets: [] as string[] })),
  ].filter((x) => x.body || x.bullets.length);
  return {
    id: b.slug,
    brand: b.brand,
    title: b.title,
    subtitle: b.subtitle ?? undefined,
    category: b.appCategoryKey,
    department: b.departmentKey,
    subcategory: b.appSubcategory ?? '',
    price: b.price,
    originalPrice: hasDiscount ? b.mrp : undefined,
    discountPercent: b.discountPercent > 0 ? b.discountPercent : undefined,
    badge: b.badgeText ?? undefined,
    badgeTone: b.badgeTone ?? undefined,
    rating: Number(b.ratingAvg) || 0,
    reviewCount: b.reviewCount,
    recommendPercent: b.recommendPercent ?? undefined,
    image: main ? { uri: urlFor(main.bucket, main.path, 'card') } : null,
    gallery: gallery.length ? gallery : undefined,
    colors: colors.map((c) => {
      const own = images.filter((m) => m.colorId === c.id);
      const list = own.length ? own : c.id === defaultColor?.id && main ? [main] : [];
      return { name: c.name, hex: c.hex, isDefault: c.id === defaultColor?.id, images: list.map((m) => ({ uri: urlFor(m.bucket, m.path, 'full') })) };
    }),
    sizes: b.sizes,
    popularSize: b.popularSize ?? undefined,
    fabric: b.fabricType,
    highlights: b.highlights,
    description: b.description,
    isNew: b.isNew || undefined,
    isOffer: b.isOffer || undefined,
    isBestseller: b.isBestseller || undefined,
    stockLeft: computeStockLeft(b.variants),
    styleCode: b.styleCode,
    compositionCare: b.compositionCare,
    fabricStory: b.fabricStory ?? '',
    careRituals: b.careRituals ?? '',
    deliveryNote,
    fitNote: (b.fitNote ?? '').trim() || pdp.defaultFitNote,
    specifications,
    attributes,
    returnRule: b.returnRule
      ? { type: b.returnRule.type, windowDays: b.returnRule.windowDays, text: b.returnRule.customerText, exchangeAllowed: b.returnRule.exchangeAllowed }
      : null,
    mediaByColor,
    videos,
    variants: activeVariants.map((v) => ({ sku: v.sku, color: colorName.get(v.colorId) ?? '', size: v.size, stock: v.stockQty })),
    soldOut: activeVariants.filter((v) => v.stockQty === 0).map((v) => ({ color: colorName.get(v.colorId) ?? '', size: v.size })),
    isFeatured: b.isFeatured,
    searchTags: b.searchTags,
    relatedIds: b.relatedSlugs,
    updatedAt: new Date(b.updatedAt).toISOString(),
  };
}
