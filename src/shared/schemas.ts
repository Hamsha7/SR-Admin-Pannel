import { z } from 'zod';
import { AUDIENCES, BADGE_TONES, MAX_IMAGES_PER_GROUP, MEDIA_ROLES, NOTIFICATION_CATEGORIES, PRODUCT_STATUSES, TAG_TONES } from './constants';

export const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
export const STYLE_CODE_RE = /^SR-[A-Z]{2,4}-\d{3,}$/;

const uuid = z.string().uuid();
const optText = (max: number) => z.string().trim().max(max).optional().or(z.literal('')).transform((v) => v || undefined);

export const colorSchema = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(1, 'Colour name is required').max(40),
  hex: z.string().regex(HEX_RE, 'Hex must look like #EDDDC9'),
  isDefault: z.boolean().default(false),
});

export const variantSchema = z.object({
  id: uuid.optional(),
  colorName: z.string().min(1),
  size: z.string().min(1),
  sku: z.string().trim().min(3).max(60).regex(/^[A-Z0-9-]+$/, 'SKU: capitals, digits and dashes only'),
  stockQty: z.coerce.number().int().min(0),
  lowStockThreshold: z.coerce.number().int().min(0).default(3),
  isActive: z.boolean().default(true),
});

export const productMediaSchema = z.object({
  mediaId: uuid,
  colorName: z.string().nullable(),
  kind: z.enum(['image', 'video']),
  role: z.enum(MEDIA_ROLES),
  autoplayMuted: z.boolean().default(true),
  loop: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

export const productNotificationSchema = z.object({
  send: z.boolean().default(false),
  title: z.string().max(80).default(''),
  body: z.string().max(240).default(''),
  audience: z.enum(AUDIENCES).default('all'),
  when: z.enum(['now', 'publish']).default('publish'),
});

/** Shape saved by the product editor. Draft-level checks only; publishing runs `publishChecklist` on top. */
export const productInputSchema = z
  .object({
    id: uuid.optional(),
    styleCode: z.string().trim().regex(STYLE_CODE_RE, 'Style code must look like SR-BRA-001'),
    slug: z.string().trim().regex(/^[a-z0-9-]+$/, 'Slug: lowercase letters, digits and dashes').max(80),
    brand: z.string().trim().min(1, 'Brand is required').max(60),
    title: z.string().trim().min(3, 'Name must be 3–80 characters').max(80, 'Name must be 3–80 characters'),
    subtitle: optText(60),
    departmentId: uuid,
    categoryId: uuid,
    garmentTypeId: uuid.nullable().optional(),
    description: z.string().max(2000, 'Description must be at most 2000 characters').default(''),
    fabricType: z.string().max(120).default(''),
    compositionCare: z.string().max(400).default(''),
    highlights: z
      .array(z.string().trim().max(60, 'Each highlight ≤ 60 characters'))
      .transform((a) => a.filter(Boolean))
      .refine((a) => a.length <= 8, 'At most 8 highlights'),
    fabricStory: z.string().trim().max(1500, 'At most 1500 characters').default(''),
    careRituals: z.string().trim().max(1500, 'At most 1500 characters').default(''),
    deliveryNote: z.string().trim().max(800, 'At most 800 characters').default(''),
    fitNote: z.string().trim().max(300, 'At most 300 characters').default(''),
    extraSections: z
      .array(z.object({ title: z.string().trim().min(1, 'Section title is required').max(80), body: z.string().trim().min(1, 'Section text is required').max(1500) }))
      .max(6, 'At most 6 extra sections')
      .default([]),
    recommendPercent: z.coerce.number().int().min(0).max(100).nullable().default(null),
    baseRating: z.coerce.number().min(0, 'Rating 0–5').max(5, 'Rating 0–5').default(0),
    baseReviewCount: z.coerce.number().int().min(0).default(0),
    searchTags: z.array(z.string().trim().min(1).max(40)).default([]),
    relatedIds: z.array(uuid).default([]),
    price: z.coerce.number().int('Price must be whole rupees').min(1, 'Price must be at least ₹1'),
    mrp: z.coerce.number({ message: 'MRP is required' }).int('MRP must be whole rupees').min(1, 'MRP is required'),
    discountOverride: z.coerce.number().int().min(0).max(90).nullable().default(null),
    badgeText: optText(40),
    badgeTone: z.enum(BADGE_TONES).nullable().optional(),
    colors: z.array(colorSchema).min(1, 'Add at least one colour'),
    sizes: z.array(z.string().min(1)).min(1, 'Pick at least one size'),
    customSizes: z.array(z.string().min(1)).default([]),
    popularSize: z.string().nullable().optional(),
    variants: z.array(variantSchema).default([]),
    media: z.array(productMediaSchema).default([]),
    videoPlacements: z.array(z.enum(['home_featured', 'new_in', 'seasonal_offer'])).default([]),
    attributes: z.record(z.string(), z.union([z.string(), z.number(), z.array(z.string())])).default({}),
    returnRuleId: uuid.nullable().optional(),
    isActive: z.boolean().default(true),
    isNew: z.boolean().default(false),
    isFeatured: z.boolean().default(false),
    isBestseller: z.boolean().default(false),
    isOffer: z.boolean().default(false),
    status: z.enum(PRODUCT_STATUSES).default('draft'),
    publishAt: z.string().nullable().optional(),
    unpublishAt: z.string().nullable().optional(),
    sortWeight: z.coerce.number().int().default(0),
    notification: productNotificationSchema.default({ send: false, title: '', body: '', audience: 'all', when: 'publish' }),
  })
  .superRefine((p, ctx) => {
    if (p.mrp < p.price) ctx.addIssue({ code: 'custom', path: ['mrp'], message: 'MRP must be greater than or equal to the selling price' });
    const names = p.colors.map((c) => c.name.toLowerCase());
    if (new Set(names).size !== names.length) ctx.addIssue({ code: 'custom', path: ['colors'], message: 'Colour names must be unique' });
    const skus = p.variants.map((v) => v.sku);
    if (new Set(skus).size !== skus.length) ctx.addIssue({ code: 'custom', path: ['variants'], message: 'SKUs must be unique' });
    if (p.popularSize && !p.sizes.includes(p.popularSize))
      ctx.addIssue({ code: 'custom', path: ['popularSize'], message: 'Popular size must be one of the selected sizes' });
    const perGroup = new Map<string, number>();
    for (const m of p.media) {
      if (m.kind !== 'image' || m.role === 'main') continue;
      const k = m.colorName ?? '';
      perGroup.set(k, (perGroup.get(k) ?? 0) + 1);
    }
    for (const [k, n] of perGroup)
      if (n > MAX_IMAGES_PER_GROUP)
        ctx.addIssue({ code: 'custom', path: ['media'], message: `${k || 'Extra detail'} photos: at most ${MAX_IMAGES_PER_GROUP} (now ${n})` });
    if (p.status === 'scheduled' && !p.publishAt)
      ctx.addIssue({ code: 'custom', path: ['publishAt'], message: 'Pick a publish date to schedule' });
    if (p.publishAt && p.unpublishAt && new Date(p.unpublishAt) <= new Date(p.publishAt))
      ctx.addIssue({ code: 'custom', path: ['unpublishAt'], message: 'Unpublish must be after publish' });
  });
export type ProductInput = z.infer<typeof productInputSchema>;

export interface ChecklistItem {
  key: string;
  label: string;
  ok: boolean;
  level: 'error' | 'warning';
}

export interface ChecklistContext {
  requiredAttributes: { id: string; label: string }[];
  categorySizes: string[];
}

/** The "completeness checklist": every Required field from the Sheet. Errors block publishing; warnings do not. */
export function publishChecklist(p: Partial<ProductInput>, ctx: ChecklistContext): ChecklistItem[] {
  const colors = p.colors ?? [];
  const media = p.media ?? [];
  const images = media.filter((m) => m.kind === 'image');
  const hasMain = images.some((m) => m.role === 'main');
  const colorsMissingFront = colors.filter(
    (c) => !images.some((m) => m.colorName === c.name && (m.role === 'front' || m.role === 'main')),
  );
  const hasVideo = media.some((m) => m.kind === 'video');
  const attrs = p.attributes ?? {};
  const missingAttrs = ctx.requiredAttributes.filter((a) => {
    const v = attrs[a.id];
    return v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
  });
  const allSizes = new Set([...ctx.categorySizes, ...(p.customSizes ?? [])]);
  const badSizes = (p.sizes ?? []).filter((s) => !allSizes.has(s));
  const desc = (p.description ?? '').trim();
  const activeVariants = (p.variants ?? []).filter((v) => v.isActive);

  const items: ChecklistItem[] = [
    { key: 'styleCode', label: 'Style code', ok: !!p.styleCode, level: 'error' },
    { key: 'title', label: 'Product name', ok: !!p.title && p.title.length >= 3, level: 'error' },
    { key: 'department', label: 'Department', ok: !!p.departmentId, level: 'error' },
    { key: 'category', label: 'Category → garment type', ok: !!p.categoryId && !!p.garmentTypeId, level: 'error' },
    { key: 'description', label: 'Description (30–2000 characters)', ok: desc.length >= 30 && desc.length <= 2000, level: 'error' },
    { key: 'mainImage', label: 'Main product photo', ok: hasMain, level: 'error' },
    {
      key: 'colorImages',
      label: colorsMissingFront.length
        ? `Front photo for every colour (missing: ${colorsMissingFront.map((c) => c.name).join(', ')})`
        : 'Front photo for every colour',
      ok: colors.length > 0 && colorsMissingFront.length === 0,
      level: 'error',
    },
    { key: 'price', label: 'Selling price', ok: !!p.price && p.price >= 1, level: 'error' },
    { key: 'mrp', label: 'MRP (≥ selling price)', ok: !!p.mrp && !!p.price && p.mrp >= p.price, level: 'error' },
    { key: 'sizes', label: 'Sizes', ok: (p.sizes ?? []).length > 0 && badSizes.length === 0, level: 'error' },
    { key: 'colors', label: 'Colours (name + hex)', ok: colors.length > 0, level: 'error' },
    { key: 'variants', label: 'SKU + stock for each size × colour', ok: activeVariants.length > 0, level: 'error' },
    { key: 'fabric', label: 'Fabric type', ok: !!p.fabricType?.trim(), level: 'error' },
    { key: 'care', label: 'Material composition & care', ok: !!p.compositionCare?.trim(), level: 'error' },
    {
      key: 'attributes',
      label: missingAttrs.length ? `Category fit attributes (missing: ${missingAttrs.map((a) => a.label).join(', ')})` : 'Category fit attributes',
      ok: missingAttrs.length === 0,
      level: 'error',
    },
    { key: 'returnRule', label: 'Return / hygiene rule', ok: !!p.returnRuleId, level: 'error' },
    { key: 'highlights', label: 'Design-note bullet points (recommended)', ok: (p.highlights ?? []).filter((h) => h.trim()).length > 0, level: 'warning' },
    { key: 'fabricStory', label: 'Fabric, traceability & craft text (recommended)', ok: !!p.fabricStory?.trim(), level: 'warning' },
    { key: 'careRituals', label: 'Care rituals text (recommended)', ok: !!p.careRituals?.trim(), level: 'warning' },
    { key: 'video', label: 'Main product video (recommended)', ok: hasVideo, level: 'warning' },
    { key: 'detailImages', label: 'Extra detail / back photos (recommended)', ok: images.some((m) => ['back', 'detail', 'angle', 'fit'].includes(m.role)), level: 'warning' },
  ];
  return items;
}

export function publishBlockers(items: ChecklistItem[]) {
  return items.filter((i) => i.level === 'error' && !i.ok);
}

// ---------- other entities ----------
export const couponSchema = z
  .object({
    id: uuid.optional(),
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Code: 3–20 capitals/digits'),
    discountType: z.enum(['flat', 'percent']),
    amount: z.coerce.number().int().min(0).default(0),
    percent: z.coerce.number().int().min(1).max(90).nullable().default(null),
    discountText: z.string().trim().min(1).max(40),
    minOrder: z.coerce.number().int().min(0).default(0),
    maxDiscount: z.coerce.number().int().min(0).nullable().default(null),
    description: z.string().max(200).default(''),
    startsAt: z.string().nullable().default(null),
    endsAt: z.string().nullable().default(null),
    usageLimit: z.coerce.number().int().min(1).nullable().default(null),
    perUserLimit: z.coerce.number().int().min(1).nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .superRefine((c, ctx) => {
    if (c.discountType === 'flat' && c.amount < 1) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Enter the flat amount' });
    if (c.discountType === 'percent' && !c.percent) ctx.addIssue({ code: 'custom', path: ['percent'], message: 'Enter the percent' });
  });
export type CouponInput = z.infer<typeof couponSchema>;

export const notificationSchema = z.object({
  id: uuid.optional(),
  category: z.enum(NOTIFICATION_CATEGORIES),
  tag: z.string().max(20).default(''),
  tagTone: z.enum(TAG_TONES).default('sand'),
  title: z.string().trim().min(3).max(80),
  body: z.string().trim().min(3).max(240),
  imageMediaId: uuid.nullable().default(null),
  target: z.any().nullable().default(null),
  audience: z.enum(AUDIENCES).default('all'),
  sendPush: z.boolean().default(true),
  scheduledAt: z.string().nullable().default(null),
});
export type NotificationInput = z.infer<typeof notificationSchema>;

export const storeSettingsSchema = z.object({
  deliveryFeeStandard: z.coerce.number().int().min(0),
  deliveryFeeExpress: z.coerce.number().int().min(0),
  deliveryFeeSameday: z.coerce.number().int().min(0),
  freeDeliveryThreshold: z.coerce.number().int().min(0).nullable(),
  gstPercent: z.coerce.number().min(0).max(28),
  giftWrapPrice: z.coerce.number().int().min(0),
  supportPhone: z.string().max(40).nullable(),
  supportEmail: z.string().max(120).nullable(),
  termsText: z.string().max(20000),
  privacyText: z.string().max(20000),
  returnsText: z.string().max(20000),
  appMinVersion: z.string().max(20).nullable(),
  specTitleDescription: z.string().trim().min(1).max(80),
  specTitleFabric: z.string().trim().min(1).max(80),
  specTitleCare: z.string().trim().min(1).max(80),
  specTitleDelivery: z.string().trim().min(1).max(80),
  defaultDeliveryNote: z.string().trim().max(800),
  defaultFitNote: z.string().trim().max(300),
});
export type StoreSettingsInput = z.infer<typeof storeSettingsSchema>;

/** CMS target: where a banner / tile / notification takes the user in the app. */
export const targetSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('category'), category: z.string().min(1), title: z.string().default('') }),
    z.object({ type: z.literal('product'), productId: z.string().min(1) }),
    z.object({ type: z.literal('collection'), slug: z.string().min(1) }),
    z.object({ type: z.literal('offers') }),
    z.object({ type: z.literal('screen'), screen: z.string().min(1), params: z.record(z.string(), z.any()).optional() }),
    z.object({ type: z.literal('url'), url: z.string().url() }),
  ])
  .nullable();
export type Target = z.infer<typeof targetSchema>;

export const pageSectionSchema = z.object({
  id: uuid.optional(),
  page: z.enum(['home', 'explore', 'new_in', 'offers', 'women', 'men', 'kids', 'search']),
  sectionType: z.string().min(1),
  title: z.string().max(120).nullable().default(null),
  subtitle: z.string().max(200).nullable().default(null),
  ctaLabel: z.string().max(40).nullable().default(null),
  mediaId: uuid.nullable().default(null),
  videoMediaId: uuid.nullable().default(null),
  target: targetSchema.default(null),
  productQuery: z
    .object({ flag: z.enum(['is_new', 'is_bestseller', 'is_featured', 'is_offer', 'back_in_stock']).optional(), category: z.string().optional(), department: z.string().optional(), limit: z.number().int().min(1).max(40).default(8) })
    .nullable()
    .default(null),
  productIds: z.array(uuid).default([]),
  startsAt: z.string().nullable().default(null),
  endsAt: z.string().nullable().default(null),
  isActive: z.boolean().default(true),
  /** The banner image already contains its headline/button: the app shows the image only, no overlay text. */
  textInImage: z.boolean().default(false),
});
export type PageSectionInput = z.infer<typeof pageSectionSchema>;
