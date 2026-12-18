import { sql } from '../db';
import { urlFor } from '../media-url';
import { loadBundles } from './catalog-read';
import { toAppProduct, type AppProduct } from '@/shared/mapping';

const activeWindow = (alias = '') => {
  const a = alias ? `${alias}.` : '';
  return `${a}is_active and (${a}starts_at is null or ${a}starts_at <= now()) and (${a}ends_at is null or ${a}ends_at > now())`;
};

export async function appProductsByIds(ids: string[]): Promise<AppProduct[]> {
  const bundles = await loadBundles(ids);
  const order = new Map(ids.map((id, i) => [id, i]));
  return bundles.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)).map((b) => toAppProduct(b, urlFor));
}

interface RailQuery {
  flag?: 'is_new' | 'is_bestseller' | 'is_featured' | 'is_offer' | 'back_in_stock';
  category?: string;
  department?: string;
  limit?: number;
}

/** Rule-based product rails, e.g. {flag:'is_new', limit:4} for "New & Noteworthy". */
export async function resolveRail(q: RailQuery): Promise<string[]> {
  const limit = Math.min(q.limit ?? 8, 40);
  const flag = q.flag ?? null;
  const rows = await sql`
    select p.id from live_products p
    join categories c on c.id = p.category_id
    join departments d on d.id = p.department_id
    where (${flag}::text is null
        or (${flag} = 'is_new' and p.is_new) or (${flag} = 'is_bestseller' and p.is_bestseller)
        or (${flag} = 'is_featured' and p.is_featured)
        or (${flag} = 'is_offer' and (p.is_offer or p.discount_percent > 0))
        or (${flag} = 'back_in_stock' and exists (
              select 1 from stock_movements sm join product_variants v on v.id = sm.variant_id
              where v.product_id = p.id and sm.old_qty = 0 and sm.new_qty > 0 and sm.at > now() - interval '14 days')))
      and (${q.category ?? null}::text is null or c.app_category_key = ${q.category ?? null} or c.key = ${q.category ?? null})
      and (${q.department ?? null}::text is null or d.key = ${q.department ?? null})
    order by p.sort_weight desc, p.updated_at desc
    limit ${limit}`;
  return rows.map((r) => r.id as string);
}

export async function pageSections(page: string) {
  const rows = await sql.unsafe(
    `select s.*, m.bucket as m_bucket, m.path as m_path, v.bucket as v_bucket, v.path as v_path,
            v.duration_sec as v_duration, v.aspect_ratio as v_aspect, vp.bucket as vp_bucket, vp.path as vp_path
     from page_sections s
     left join media m on m.id = s.media_id
     left join media v on v.id = s.video_media_id
     left join media vp on vp.id = v.poster_media_id
     where s.page = $1 and ${activeWindow('s')}
     order by s.sort_order, s.created_at`,
    [page],
  );

  // Video placements for this page (New In reel, Seasonal Offer, Home featured)
  const placement = { home: 'home_featured', new_in: 'new_in', offers: 'seasonal_offer' }[page];
  const videos = placement
    ? await sql.unsafe(
        `select vp.*, m.bucket, m.path, m.duration_sec, m.aspect_ratio, pm.bucket as p_bucket, pm.path as p_path, p.slug as product_slug
         from video_placements vp join media m on m.id = vp.video_media_id
         left join media pm on pm.id = m.poster_media_id
         left join live_products p on p.id = vp.product_id
         where vp.placement = $1 and ${activeWindow('vp')} and (vp.product_id is null or p.id is not null)
         order by vp.sort_order, vp.created_at desc`,
        [placement],
      )
    : [];

  const sections = [];
  for (const s of rows as any[]) {
    let productIds: string[] = s.productIds ?? [];
    if (s.productQuery) productIds = await resolveRail(s.productQuery);
    else if (productIds.length) {
      const live = await sql`select id from live_products where id = any(${productIds}::uuid[])`;
      const ok = new Set(live.map((r) => r.id));
      productIds = productIds.filter((id) => ok.has(id));
    }
    sections.push({
      id: s.id,
      type: s.sectionType,
      title: s.title,
      subtitle: s.subtitle,
      ctaLabel: s.ctaLabel,
      image: s.mPath ? { uri: urlFor(s.mBucket, s.mPath, 'full') } : null,
      video: s.vPath
        ? {
            uri: urlFor(s.vBucket, s.vPath),
            posterUri: s.vpPath ? urlFor(s.vpBucket, s.vpPath, 'card') : undefined,
            durationSec: s.vDuration ? Number(s.vDuration) : undefined,
            aspectRatio: s.vAspect ?? undefined,
          }
        : null,
      target: s.target,
      extra: s.extra,
      products: productIds.length ? await appProductsByIds(productIds) : [],
      endsAt: s.endsAt,
    });
  }
  return {
    page,
    sections,
    videos: (videos as any[]).map((v) => ({
      id: v.id,
      title: v.title,
      uri: urlFor(v.bucket, v.path),
      posterUri: v.pPath ? urlFor(v.pBucket, v.pPath, 'card') : undefined,
      durationSec: v.durationSec ? Number(v.durationSec) : undefined,
      aspectRatio: v.aspectRatio ?? undefined,
      productId: v.productSlug ?? undefined,
    })),
  };
}

export async function activeCoupons() {
  const rows = await sql.unsafe(`select * from coupons where ${activeWindow()} order by min_order`);
  return (rows as any[]).map((c) => ({
    code: c.code,
    discountText: c.discountText,
    discountAmount: c.discountType === 'flat' ? c.amount : 0,
    discountPercent: c.discountType === 'percent' ? c.percent : undefined,
    minOrder: c.minOrder,
    maxDiscount: c.maxDiscount ?? undefined,
    description: c.description,
    endsAt: c.endsAt ?? undefined,
  }));
}

export async function publicSettings() {
  const [s] = await sql`select * from store_settings where id = 1`;
  return {
    deliveryFees: { standard: s.deliveryFeeStandard, express: s.deliveryFeeExpress, sameday: s.deliveryFeeSameday },
    freeDeliveryThreshold: s.freeDeliveryThreshold,
    gstPercent: Number(s.gstPercent),
    giftWrapPrice: s.giftWrapPrice,
    support: { phone: s.supportPhone, email: s.supportEmail },
    legal: { terms: s.termsText, privacy: s.privacyText, returns: s.returnsText },
    appMinVersion: s.appMinVersion,
    productPage: {
      sectionTitles: { description: s.specTitleDescription, fabric: s.specTitleFabric, care: s.specTitleCare, delivery: s.specTitleDelivery },
      defaultDeliveryNote: s.defaultDeliveryNote,
      defaultFitNote: s.defaultFitNote,
    },
  };
}

export async function publicNotifications(audience?: string) {
  const rows = await sql`
    select n.*, m.bucket, m.path from notifications n left join media m on m.id = n.image_media_id
    where n.status = 'sent' and (n.audience = 'all' or ${audience ?? null}::text is null or n.audience = ${audience ?? null})
    order by n.sent_at desc limit 50`;
  return rows.map((n: any) => ({
    id: n.id,
    category: n.category,
    tag: n.tag,
    tagTone: n.tagTone,
    title: n.title,
    body: n.body,
    image: n.path ? { uri: urlFor(n.bucket, n.path, 'card') } : undefined,
    target: n.target,
    sentAt: n.sentAt,
  }));
}

export async function publicTaxonomy() {
  const [departments, categories, sizeSystems] = await Promise.all([
    sql`select key, label, sort_order from departments where is_active order by sort_order`,
    sql`select c.key, c.label, c.app_category_key, d.key as department, s.name as size_system, c.sort_order,
          m.bucket, m.path,
          coalesce((select json_agg(json_build_object('label', g.label, 'subcategory', g.app_subcategory) order by g.sort_order)
                    from garment_types g where g.category_id = c.id), '[]') as garment_types
        from categories c join departments d on d.id = c.department_id
        left join size_systems s on s.id = c.size_system_id left join media m on m.id = c.banner_media_id
        where c.is_active and c.archived_at is null order by d.sort_order, c.sort_order`,
    sql`select name, label, sizes from size_systems order by name`,
  ]);
  return {
    departments,
    categories: categories.map((c: any) => ({
      key: c.key, label: c.label, appCategory: c.appCategoryKey, department: c.department, sizeSystem: c.sizeSystem,
      sortOrder: c.sortOrder, garmentTypes: c.garmentTypes, banner: c.path ? { uri: urlFor(c.bucket, c.path, 'full') } : null,
    })),
    sizeSystems,
  };
}

export async function registerPushToken(input: { token: string; platform?: string; department?: string; customerId?: string }) {
  await sql`
    insert into push_tokens (token, platform, department_pref, customer_id)
    values (${input.token}, ${input.platform ?? null}, ${input.department ?? null}, ${input.customerId ?? null})
    on conflict (token) do update set platform = excluded.platform, department_pref = excluded.department_pref,
      is_active = true, last_seen_at = now()`;
}

/** Approved reviews for the product page ("Client Impressions"), newest first. */
export async function publicReviews(productId: string, limit = 20, offset = 0) {
  const rows = await sql`
    select id, author_name, city, size, shade, rating, headline, text, verified, recommends, admin_reply, created_at
    from reviews where product_id = ${productId} and status = 'approved'
    order by created_at desc limit ${limit} offset ${offset}`;
  return rows.map((r: any) => ({
    id: r.id, author: r.authorName, city: r.city ?? undefined, size: r.size ?? undefined, shade: r.shade ?? undefined,
    rating: r.rating, headline: r.headline ?? undefined, text: r.text, verified: r.verified, reply: r.adminReply ?? undefined,
    date: new Date(r.createdAt).toISOString(),
  }));
}

/** A review sent from the app: always pending and unverified until an admin approves it in the Reviews screen. */
export async function submitReview(
  productId: string,
  r: {
    author: string; city?: string; size?: string; shade?: string; rating: number; headline?: string; text: string;
    recommends?: boolean; dimensions?: string[];
  },
): Promise<string> {
  const [row] = await sql`
    insert into reviews (product_id, author_name, city, size, shade, rating, headline, text, verified, recommends, dimensions, status)
    values (${productId}, ${r.author}, ${r.city ?? null}, ${r.size ?? null}, ${r.shade ?? null}, ${r.rating},
            ${r.headline ?? null}, ${r.text}, false, ${r.recommends ?? null}, ${r.dimensions ?? []}::text[], 'pending')
    returning id`;
  return row.id as string;
}
