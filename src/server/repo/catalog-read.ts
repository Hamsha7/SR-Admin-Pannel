import { sql, type Q } from '../db';
import type { ProductBundle } from '@/shared/mapping';

/** Loads everything needed to build app Product payloads, in 6 queries regardless of product count. */
export async function loadBundles(productIds: string[], q: Q = sql): Promise<ProductBundle[]> {
  if (productIds.length === 0) return [];
  const products = await q`
    select p.*, d.key as department_key, c.app_category_key, g.app_subcategory,
           r.type as rr_type, r.window_days as rr_window_days, r.customer_text as rr_customer_text, r.exchange_allowed as rr_exchange_allowed
    from products p
    join departments d on d.id = p.department_id
    join categories c on c.id = p.category_id
    left join garment_types g on g.id = p.garment_type_id
    left join return_rules r on r.id = p.return_rule_id
    where p.id = any(${productIds}::uuid[])
    order by p.sort_weight desc, p.created_at desc`;
  const [colors, variants, media, attrs, rel, [settings]] = await Promise.all([
    q`select * from product_colors where product_id = any(${productIds}::uuid[]) order by sort_order`,
    q`select * from product_variants where product_id = any(${productIds}::uuid[])`,
    q`select pm.*, m.bucket, m.path, m.duration_sec, m.aspect_ratio, m.alt_text, pm2.bucket as poster_bucket, pm2.path as poster_path
      from product_media pm join media m on m.id = pm.media_id left join media pm2 on pm2.id = m.poster_media_id
      where pm.product_id = any(${productIds}::uuid[]) order by pm.sort_order`,
    q`select pa.product_id, ad.label, pa.value from product_attributes pa join attribute_definitions ad on ad.id = pa.attribute_definition_id
      where pa.product_id = any(${productIds}::uuid[]) order by ad.sort_order`,
    q`select pr.product_id, p2.slug from product_relations pr join live_products p2 on p2.id = pr.related_product_id
      where pr.product_id = any(${productIds}::uuid[])`,
    q`select spec_title_description, spec_title_fabric, spec_title_care, spec_title_delivery, default_delivery_note, default_fit_note
      from store_settings where id = 1`,
  ]);
  const pdp = {
    titleDescription: settings?.specTitleDescription ?? 'Atelier Description & Design Notes',
    titleFabric: settings?.specTitleFabric ?? 'Fabric, Traceability & Craft',
    titleCare: settings?.specTitleCare ?? 'Preservation & Care Rituals',
    titleDelivery: settings?.specTitleDelivery ?? 'Complimentary Delivery & Doorstep Fitting',
    defaultDeliveryNote: settings?.defaultDeliveryNote ?? '',
    defaultFitNote: settings?.defaultFitNote ?? '',
  };
  const group = <T extends { productId: string }>(rows: readonly T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) (m.get(r.productId) ?? m.set(r.productId, []).get(r.productId)!).push(r);
    return m;
  };
  type Row = Record<string, any> & { productId: string };
  const gc = group(colors as unknown as Row[]);
  const gv = group(variants as unknown as Row[]);
  const gm = group(media as unknown as Row[]);
  const ga = group(attrs as unknown as Row[]);
  const gr = group(rel as unknown as Row[]);

  return products.map((p: any) => ({
    id: p.id,
    slug: p.slug,
    styleCode: p.styleCode,
    brand: p.brand,
    title: p.title,
    subtitle: p.subtitle,
    departmentKey: p.departmentKey,
    appCategoryKey: p.appCategoryKey,
    appSubcategory: p.appSubcategory,
    description: p.description,
    fabricType: p.fabricType,
    compositionCare: p.compositionCare,
    highlights: p.highlights,
    fabricStory: p.fabricStory ?? '',
    careRituals: p.careRituals ?? '',
    deliveryNote: p.deliveryNote ?? '',
    fitNote: p.fitNote ?? '',
    extraSections: p.extraSections ?? [],
    pdp,
    price: p.price,
    mrp: p.mrp,
    discountPercent: p.discountPercent,
    badgeText: p.badgeText,
    badgeTone: p.badgeTone,
    ratingAvg: p.ratingAvg,
    reviewCount: p.reviewCount,
    recommendPercent: p.recommendPercent,
    sizes: p.sizes,
    popularSize: p.popularSize,
    searchTags: p.searchTags,
    isNew: p.isNew,
    isOffer: p.isOffer,
    isBestseller: p.isBestseller,
    isFeatured: p.isFeatured,
    updatedAt: p.updatedAt,
    returnRule: p.rrType
      ? { type: p.rrType, windowDays: p.rrWindowDays, customerText: p.rrCustomerText, exchangeAllowed: p.rrExchangeAllowed }
      : null,
    colors: (gc.get(p.id) ?? []).map((c) => ({ id: c.id, name: c.name, hex: c.hex, sortOrder: c.sortOrder, isDefault: c.isDefault })),
    variants: (gv.get(p.id) ?? []).map((v) => ({
      sku: v.sku, colorId: v.colorId, size: v.size, stockQty: v.stockQty, lowStockThreshold: v.lowStockThreshold, isActive: v.isActive,
    })),
    media: (gm.get(p.id) ?? []).map((m) => ({
      bucket: m.bucket, path: m.path, kind: m.kind, role: m.role, colorId: m.colorId, sortOrder: m.sortOrder,
      durationSec: m.durationSec === null ? null : Number(m.durationSec), aspectRatio: m.aspectRatio,
      posterBucket: m.posterBucket, posterPath: m.posterPath, autoplayMuted: m.autoplayMuted, loop: m.loop, altText: m.altText,
    })),
    attributes: (ga.get(p.id) ?? []).map((a) => ({ label: a.label, value: a.value })),
    relatedSlugs: (gr.get(p.id) ?? []).map((r) => r.slug),
  }));
}

export async function liveProductIds(opts: { updatedSince?: Date; slug?: string } = {}): Promise<string[]> {
  const rows = await sql`
    select id from live_products
    where (${opts.updatedSince ?? null}::timestamptz is null or updated_at > ${opts.updatedSince ?? null}::timestamptz)
      and (${opts.slug ?? null}::text is null or slug = ${opts.slug ?? null}::text)
    order by sort_weight desc, created_at desc`;
  return rows.map((r) => r.id as string);
}

export async function catalogVersion(): Promise<number> {
  const [row] = await sql`select value from app_meta where key = 'catalog_version'`;
  return Number(row?.value ?? 0);
}
