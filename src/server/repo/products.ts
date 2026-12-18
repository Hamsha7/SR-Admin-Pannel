import { sql, type Tx } from '../db';
import { audit, type Actor } from '../audit';
import { urlFor } from '../media-url';
import { sendNotification } from './notifications';
import { refreshProductRating } from './ops';
import { can } from '@/shared/permissions';
import type { Role } from '@/shared/constants';
import { publishBlockers, publishChecklist, type ChecklistContext, type ProductInput } from '@/shared/schemas';
import { nextStyleCode } from '@/shared/generators';

export interface ProductListFilters {
  q?: string;
  department?: string;
  category?: string;
  flag?: string;
  status?: string;
  stock?: 'out' | 'low' | 'in';
  missing?: 'media';
  sort?: string;
  page?: number;
  perPage?: number;
}

const SORTS: Record<string, string> = {
  updated: 'p.updated_at desc',
  name: 'p.title asc',
  price: 'p.price asc',
  '-price': 'p.price desc',
  stock: 'total_stock asc',
  style: 'p.style_code asc',
};

export async function listProducts(f: ProductListFilters) {
  const perPage = Math.min(f.perPage ?? 25, 5000);
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  const flag = f.flag ?? null;
  const orderBy = SORTS[f.sort ?? 'updated'] ?? SORTS.updated;
  const rows = await sql`
    with stock as (
      select product_id, sum(stock_qty)::int as total_stock,
             count(*) filter (where is_active and stock_qty = 0)::int as out_count,
             count(*) filter (where is_active and stock_qty > 0 and stock_qty <= low_stock_threshold)::int as low_count
      from product_variants group by product_id
    )
    select p.id, p.style_code, p.slug, p.title, p.brand, p.price, p.mrp, p.discount_percent, p.status, p.is_active, p.is_new,
           p.is_featured, p.is_bestseller, p.is_offer, p.updated_at, p.publish_at,
           d.label as department, c.label as category, g.label as garment_type,
           coalesce(s.total_stock, 0) as total_stock, coalesce(s.out_count, 0) as out_count, coalesce(s.low_count, 0) as low_count,
           (select json_agg(json_build_object('name', pc.name, 'hex', pc.hex) order by pc.sort_order) from product_colors pc where pc.product_id = p.id) as colors,
           (select json_build_object('bucket', m.bucket, 'path', m.path) from product_media pm join media m on m.id = pm.media_id
             where pm.product_id = p.id and pm.kind = 'image' order by (pm.role = 'main') desc, pm.sort_order limit 1) as thumb,
           exists (select 1 from live_products lp where lp.id = p.id) as is_live,
           count(*) over() as total
    from products p
    join departments d on d.id = p.department_id
    join categories c on c.id = p.category_id
    left join garment_types g on g.id = p.garment_type_id
    left join stock s on s.product_id = p.id
    where (${q}::text is null or p.title ilike ${q} or p.style_code ilike ${q} or p.slug ilike ${q}
           or exists (select 1 from product_variants v where v.product_id = p.id and v.sku ilike ${q}))
      and (${f.department ?? null}::text is null or d.key = ${f.department ?? null})
      and (${f.category ?? null}::text is null or c.key = ${f.category ?? null})
      and (${f.status ?? null}::text is null or p.status = ${f.status ?? null})
      and (${f.status === 'archived'} or p.status <> 'archived')
      and (${flag}::text is null
           or (${flag} = 'active' and p.is_active) or (${flag} = 'inactive' and not p.is_active)
           or (${flag} = 'new' and p.is_new) or (${flag} = 'featured' and p.is_featured)
           or (${flag} = 'bestseller' and p.is_bestseller) or (${flag} = 'offer' and (p.is_offer or p.discount_percent > 0)))
      and (${f.stock ?? null}::text is null
           or (${f.stock ?? null} = 'out' and coalesce(s.out_count, 0) > 0)
           or (${f.stock ?? null} = 'low' and coalesce(s.low_count, 0) > 0)
           or (${f.stock ?? null} = 'in' and coalesce(s.out_count, 0) = 0))
      and (${f.missing ?? null}::text is null or (
           not exists (select 1 from product_media pm where pm.product_id = p.id and pm.kind = 'image' and pm.role = 'main')
           or exists (select 1 from product_media pm join media m on m.id = pm.media_id where pm.product_id = p.id and m.needs_photo)
           or exists (select 1 from product_colors pc where pc.product_id = p.id and not exists (
                select 1 from product_media pm where pm.color_id = pc.id and pm.kind = 'image' and pm.role in ('front','main')))))
    order by ${sql.unsafe(orderBy)}
    limit ${perPage} offset ${(page - 1) * perPage}`;
  return {
    total: Number(rows[0]?.total ?? 0),
    page,
    perPage,
    rows: rows.map((r: any) => ({ ...r, thumbUrl: r.thumb ? urlFor(r.thumb.bucket, r.thumb.path, 'thumb') : null })),
  };
}

export async function editorContext() {
  const [departments, categories, garmentTypes, attributes, returnRules, brands, products, [settings]] = await Promise.all([
    sql`select id, key, label from departments where is_active order by sort_order`,
    sql`select c.id, c.key, c.label, c.department_id, c.style_prefix, c.default_return_rule_id, c.app_category_key,
               s.sizes as size_system_sizes, s.label as size_system_label
        from categories c left join size_systems s on s.id = c.size_system_id
        where c.archived_at is null order by c.sort_order`,
    sql`select id, category_id, label, app_subcategory from garment_types order by sort_order, label`,
    sql`select id, category_id, key, label, input_type, options, required from attribute_definitions order by sort_order`,
    sql`select id, label, type, window_days, customer_text from return_rules order by sort_order`,
    sql`select name from brands where is_active order by sort_order, name`,
    sql`select id, title, style_code from products where status <> 'archived' order by title`,
    sql`select spec_title_description, spec_title_fabric, spec_title_care, spec_title_delivery, default_delivery_note, default_fit_note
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
  return { departments, categories, garmentTypes, attributes, returnRules, brands: brands.map((b) => b.name as string), products, pdp };
}
export type EditorContext = Awaited<ReturnType<typeof editorContext>>;

export async function suggestStyleCode(categoryId: string) {
  const [cat] = await sql`select style_prefix from categories where id = ${categoryId}`;
  const prefix = (cat?.stylePrefix as string) ?? 'GEN';
  const rows = await sql`select style_code from products where style_code like ${'SR-' + prefix + '-%'}`;
  return nextStyleCode(prefix, rows.map((r) => r.styleCode as string));
}

export interface EditorMedia {
  mediaId: string;
  url: string;
  thumbUrl: string;
  kind: 'image' | 'video';
  width: number | null;
  height: number | null;
  durationSec: number | null;
  aspectRatio: string | null;
  posterUrl: string | null;
  needsPhoto: boolean;
  altText: string | null;
}

/** Product as the editor form sees it, plus resolved media URLs. */
export async function getProductForEdit(id: string) {
  const [p] = await sql`select * from products where id = ${id}`;
  if (!p) return null;
  const [colors, variants, media, attrs, rel, placements, notif] = await Promise.all([
    sql`select * from product_colors where product_id = ${id} order by sort_order`,
    sql`select v.*, c.name as color_name from product_variants v join product_colors c on c.id = v.color_id where v.product_id = ${id}`,
    sql`select pm.*, m.bucket, m.path, m.width, m.height, m.duration_sec, m.aspect_ratio, m.needs_photo, m.alt_text,
               pc.name as color_name, pm2.bucket as poster_bucket, pm2.path as poster_path
        from product_media pm join media m on m.id = pm.media_id left join product_colors pc on pc.id = pm.color_id
        left join media pm2 on pm2.id = m.poster_media_id
        where pm.product_id = ${id} order by pm.sort_order`,
    sql`select attribute_definition_id, value from product_attributes where product_id = ${id}`,
    sql`select related_product_id from product_relations where product_id = ${id}`,
    sql`select distinct placement from video_placements where product_id = ${id} and placement <> 'product_page'`,
    sql`select * from notifications where product_id = ${id} order by created_at desc limit 1`,
  ]);
  const input: ProductInput = {
    id: p.id,
    styleCode: p.styleCode,
    slug: p.slug,
    brand: p.brand,
    title: p.title,
    subtitle: p.subtitle ?? undefined,
    departmentId: p.departmentId,
    categoryId: p.categoryId,
    garmentTypeId: p.garmentTypeId,
    description: p.description,
    fabricType: p.fabricType,
    compositionCare: p.compositionCare,
    highlights: p.highlights,
    fabricStory: p.fabricStory,
    careRituals: p.careRituals,
    deliveryNote: p.deliveryNote,
    fitNote: p.fitNote,
    extraSections: p.extraSections ?? [],
    recommendPercent: p.recommendPercent,
    baseRating: Number(p.baseRating ?? 0),
    baseReviewCount: p.baseReviewCount ?? 0,
    searchTags: p.searchTags,
    relatedIds: rel.map((r) => r.relatedProductId as string),
    price: p.price,
    mrp: p.mrp,
    discountOverride: p.discountOverride,
    badgeText: p.badgeText ?? undefined,
    badgeTone: p.badgeTone,
    colors: colors.map((c) => ({ id: c.id, name: c.name, hex: c.hex, isDefault: c.isDefault })),
    sizes: p.sizes,
    customSizes: p.customSizes,
    popularSize: p.popularSize,
    variants: variants.map((v) => ({
      id: v.id, colorName: v.colorName, size: v.size, sku: v.sku, stockQty: v.stockQty, lowStockThreshold: v.lowStockThreshold, isActive: v.isActive,
    })),
    media: media.map((m) => ({
      mediaId: m.mediaId, colorName: m.colorName ?? null, kind: m.kind, role: m.role, autoplayMuted: m.autoplayMuted, loop: m.loop, sortOrder: m.sortOrder,
    })),
    videoPlacements: placements.map((r) => r.placement),
    attributes: Object.fromEntries(attrs.map((a) => [a.attributeDefinitionId, a.value])),
    returnRuleId: p.returnRuleId,
    isActive: p.isActive,
    isNew: p.isNew,
    isFeatured: p.isFeatured,
    isBestseller: p.isBestseller,
    isOffer: p.isOffer,
    status: p.status,
    publishAt: p.publishAt ? new Date(p.publishAt).toISOString() : null,
    unpublishAt: p.unpublishAt ? new Date(p.unpublishAt).toISOString() : null,
    sortWeight: p.sortWeight,
    notification: notif[0]
      ? { send: true, title: notif[0].title, body: notif[0].body, audience: notif[0].audience, when: notif[0].sendOnPublish ? 'publish' : 'now' }
      : { send: false, title: '', body: '', audience: 'all', when: 'publish' },
  } as ProductInput;
  const mediaInfo: Record<string, EditorMedia> = {};
  for (const m of media) mediaInfo[m.mediaId] = mediaRowToEditor(m);
  const [live] = await sql`select exists (select 1 from live_products where id = ${id}) as live`;
  return {
    input,
    mediaInfo,
    meta: {
      updatedAt: p.updatedAt, version: p.version, isLive: live.live as boolean,
      ratingAvg: Number(p.ratingAvg), reviewCount: p.reviewCount,
      notificationStatus: (notif[0]?.status as string | undefined) ?? null,
    },
  };
}

export function mediaRowToEditor(m: any): EditorMedia {
  return {
    mediaId: m.mediaId ?? m.id,
    url: urlFor(m.bucket, m.path, 'full'),
    thumbUrl: urlFor(m.bucket, m.path, 'thumb'),
    kind: m.kind,
    width: m.width,
    height: m.height,
    durationSec: m.durationSec === null || m.durationSec === undefined ? null : Number(m.durationSec),
    aspectRatio: m.aspectRatio,
    posterUrl: m.posterPath ? urlFor(m.posterBucket, m.posterPath, 'thumb') : null,
    needsPhoto: !!m.needsPhoto,
    altText: m.altText ?? null,
  };
}

async function checklistContext(categoryId: string): Promise<ChecklistContext> {
  const [cat] = await sql`select s.sizes from categories c left join size_systems s on s.id = c.size_system_id where c.id = ${categoryId}`;
  const attrs = await sql`select id, label from attribute_definitions where category_id = ${categoryId} and required`;
  return { categorySizes: (cat?.sizes as string[]) ?? [], requiredAttributes: attrs.map((a) => ({ id: a.id as string, label: a.label as string })) };
}

export async function getChecklist(input: Partial<ProductInput>) {
  if (!input.categoryId) return publishChecklist(input, { categorySizes: [], requiredAttributes: [] });
  return publishChecklist(input, await checklistContext(input.categoryId));
}

export type SaveIntent = 'draft' | 'publish' | 'schedule';

export class PublishBlockedError extends Error {
  constructor(public blockers: string[]) {
    super(`Can't publish yet. Missing: ${blockers.join('; ')}`);
  }
}

/** Create or update a product with all its children in one transaction. */
export async function saveProduct(input: ProductInput, actor: Actor & { role: Role }, intent: SaveIntent) {
  // "Save" keeps the status chosen in the form (draft / published / scheduled / archived);
  // "Publish now" and "Schedule" set it. Anything that is or will be live must pass the checklist.
  const finalStatus = intent === 'publish' ? 'published' : intent === 'schedule' ? 'scheduled' : input.status;

  const canPrice = can(actor.role, 'catalog.price');
  if (!canPrice) {
    const [cur] = input.id ? await sql`select price, mrp, discount_override from products where id = ${input.id}` : [];
    if (!cur) throw new Error('Your role can’t set prices. Ask a catalog editor to create this product.');
    if (cur.price !== input.price || cur.mrp !== input.mrp || cur.discountOverride !== input.discountOverride) {
      throw new Error('Your role can’t change prices (selling price, MRP, discount).');
    }
  }

  if (finalStatus === 'published' || finalStatus === 'scheduled') {
    const blockers = publishBlockers(await getChecklist(input));
    if (blockers.length) {
      // A product that is already live (e.g. imported from the old app) may be edited while still incomplete,
      // as long as the edit doesn't make it less complete. Publishing something new always needs the full checklist.
      let allowed = false;
      if (input.id && intent === 'draft') {
        const prev = await getProductForEdit(input.id);
        if (prev && (prev.input.status === 'published' || prev.input.status === 'scheduled')) {
          const prevKeys = new Set(publishBlockers(await getChecklist(prev.input)).map((b) => b.key));
          allowed = blockers.every((b) => prevKeys.has(b.key));
        }
      }
      if (!allowed) throw new PublishBlockedError(blockers.map((b) => b.label));
    }
  }
  if (finalStatus === 'scheduled' && !input.publishAt) throw new Error('Pick a publish date to schedule.');

  return sql.begin(async (tx) => {
    let before: any = null;
    if (input.id) {
      [before] = await tx`select * from products where id = ${input.id} for update`;
      if (!before) throw new Error('Product not found');
    }
    const [gt] = input.garmentTypeId ? await tx`select category_id from garment_types where id = ${input.garmentTypeId}` : [null];
    if (gt && gt.categoryId !== input.categoryId) throw new Error('Garment type does not belong to the chosen category.');

    const row = {
      styleCode: input.styleCode,
      slug: input.slug,
      brand: input.brand,
      title: input.title,
      subtitle: input.subtitle ?? null,
      departmentId: input.departmentId,
      categoryId: input.categoryId,
      garmentTypeId: input.garmentTypeId ?? null,
      description: input.description,
      fabricType: input.fabricType,
      compositionCare: input.compositionCare,
      highlights: input.highlights,
      fabricStory: input.fabricStory,
      careRituals: input.careRituals,
      deliveryNote: input.deliveryNote,
      fitNote: input.fitNote,
      extraSections: tx.json(input.extraSections as any),
      recommendPercent: input.recommendPercent,
      baseRating: input.baseRating,
      baseReviewCount: input.baseReviewCount,
      price: input.price,
      mrp: input.mrp,
      discountOverride: input.discountOverride,
      badgeText: input.badgeText ?? null,
      badgeTone: input.badgeTone ?? null,
      returnRuleId: input.returnRuleId ?? null,
      sizes: input.sizes,
      customSizes: input.customSizes,
      popularSize: input.popularSize ?? null,
      searchTags: input.searchTags,
      isActive: input.isActive,
      isNew: input.isNew,
      isFeatured: input.isFeatured,
      isBestseller: input.isBestseller,
      isOffer: input.isOffer,
      status: finalStatus,
      publishAt: finalStatus === 'published' && !input.publishAt ? new Date().toISOString() : input.publishAt ?? null,
      unpublishAt: input.unpublishAt ?? null,
      sortWeight: input.sortWeight,
      archivedAt: finalStatus === 'archived' ? (before?.archivedAt ?? new Date().toISOString()) : null,
      updatedBy: actor.id,
    };

    let id = input.id;
    try {
      if (id) {
        await tx`update products set ${tx(row as any)}, version = version + 1 where id = ${id}`;
      } else {
        const [r] = await tx`insert into products ${tx({ ...row, createdBy: actor.id } as any)} returning id`;
        id = r.id as string;
      }
    } catch (e) {
      throw friendlyDbError(e);
    }

    await saveChildren(tx, id!, input, actor);

    // Notification ("Send customer notification?")
    let notificationId: string | null = null;
    if (input.notification?.send) {
      const [existing] = await tx`select id, status from notifications where product_id = ${id} order by created_at desc limit 1`;
      if (!existing || existing.status === 'draft') {
        const n = {
          category: 'NEW IN',
          tag: 'NEW IN',
          tagTone: 'dark',
          title: input.notification.title || `New In: ${input.title}`,
          body: input.notification.body || input.subtitle || input.title,
          audience: input.notification.audience,
          target: tx.json({ type: 'product', productId: input.slug }),
          sendPush: true,
          productId: id,
          sendOnPublish: input.notification.when === 'publish',
          status: 'draft',
          updatedBy: actor.id,
        };
        if (existing) {
          await tx`update notifications set ${tx(n as any)} where id = ${existing.id}`;
          notificationId = existing.id as string;
        } else {
          const [r] = await tx`insert into notifications ${tx({ ...n, createdBy: actor.id } as any)} returning id`;
          notificationId = r.id as string;
        }
      }
    }

    const [after] = await tx`select * from products where id = ${id}`;
    await audit(tx, actor, before ? (finalStatus !== before.status ? `status:${finalStatus}` : 'update') : 'create', 'products', id!, before, after);
    return { id: id!, notificationId, status: finalStatus };
  }).then(async (res) => {
    await refreshProductRating(res.id);
    // Send "now" notifications only once the product is actually live (outside the transaction).
    if (res.notificationId) {
      const [live] = await sql`select exists (select 1 from live_products where id = ${res.id}) as live`;
      const [n] = await sql`select send_on_publish, status from notifications where id = ${res.notificationId}`;
      if (live.live && n.status === 'draft') {
        try {
          await sendNotification(res.notificationId, actor);
        } catch (e) {
          console.warn('notification send failed', e);
        }
      }
    }
    return res;
  });
}

async function saveChildren(tx: Tx, id: string, input: ProductInput, actor: Actor) {
  // colours: keep ids for unchanged names so media/variants stay attached
  const existing = await tx`select id, name from product_colors where product_id = ${id}`;
  const byName = new Map(existing.map((c) => [String(c.name).toLowerCase(), c.id as string]));
  const byId = new Set(existing.map((c) => c.id as string));
  const colorIds = new Map<string, string>();
  const keep: string[] = [];
  const hasDefault = input.colors.some((c) => c.isDefault);
  for (const [i, c] of input.colors.entries()) {
    const existingId = (c.id && byId.has(c.id) ? c.id : undefined) ?? byName.get(c.name.toLowerCase());
    const values = { name: c.name, hex: c.hex.toUpperCase(), sortOrder: i, isDefault: hasDefault ? c.isDefault : i === 0 };
    if (existingId) {
      await tx`update product_colors set ${tx(values)} where id = ${existingId}`;
      colorIds.set(c.name, existingId);
      keep.push(existingId);
    } else {
      const [r] = await tx`insert into product_colors ${tx({ ...values, productId: id })} returning id`;
      colorIds.set(c.name, r.id as string);
      keep.push(r.id as string);
    }
  }
  await tx`delete from product_colors where product_id = ${id} and not (id = any(${keep}::uuid[]))`;

  // variants: upsert on (color, size); log stock changes
  const oldVariants = await tx`select id, color_id, size, stock_qty, sku from product_variants where product_id = ${id}`;
  const oldByKey = new Map(oldVariants.map((v) => [`${v.colorId}|${v.size}`, v]));
  // Batched: one statement per kind of change instead of one per SKU. Every query is a network round trip
  // (≈200 ms from India to the EU database), so a per-row loop made Save/Duplicate take 15–30 s.
  const keepVariants: string[] = [];
  const sizeSet = new Set(input.sizes);
  const updates: { id: string; sku: string; stock_qty: number; low_stock_threshold: number; is_active: boolean }[] = [];
  const inserts: { productId: string; colorId: string; size: string; sku: string; stockQty: number; lowStockThreshold: number; isActive: boolean }[] = [];
  const movements: { variantId: string; sku: string; oldQty: number | null; newQty: number; reason: string; actorId: string }[] = [];
  for (const v of input.variants) {
    const colorId = colorIds.get(v.colorName);
    if (!colorId || !sizeSet.has(v.size)) continue; // colour or size removed
    const old = oldByKey.get(`${colorId}|${v.size}`);
    if (old) {
      updates.push({ id: old.id as string, sku: v.sku, stock_qty: v.stockQty, low_stock_threshold: v.lowStockThreshold, is_active: v.isActive });
      keepVariants.push(old.id as string);
      if (old.stockQty !== v.stockQty) movements.push({ variantId: old.id as string, sku: v.sku, oldQty: old.stockQty as number, newQty: v.stockQty, reason: 'product_editor', actorId: actor.id });
    } else {
      inserts.push({ productId: id, colorId, size: v.size, sku: v.sku, stockQty: v.stockQty, lowStockThreshold: v.lowStockThreshold, isActive: v.isActive });
    }
  }
  try {
    if (updates.length) {
      await tx`update product_variants as pv
               set sku = d.sku, stock_qty = d.stock_qty, low_stock_threshold = d.low_stock_threshold, is_active = d.is_active
               from jsonb_to_recordset(${tx.json(updates as any)}::jsonb) as d(id uuid, sku text, stock_qty int, low_stock_threshold int, is_active boolean)
               where pv.id = d.id`;
    }
    // drop removed SKUs before inserting new ones, so a re-added size can reuse its old SKU
    await tx`delete from product_variants where product_id = ${id} and not (id = any(${keepVariants}::uuid[]))`;
    if (inserts.length) {
      const created = await tx`insert into product_variants ${tx(inserts as any)} returning id, sku, stock_qty`;
      for (const r of created) movements.push({ variantId: r.id as string, sku: r.sku as string, oldQty: null, newQty: r.stockQty as number, reason: 'created', actorId: actor.id });
    }
    if (movements.length) await tx`insert into stock_movements ${tx(movements as any)}`;
  } catch (e) {
    throw friendlyDbError(e);
  }

  // media
  await tx`delete from product_media where product_id = ${id}`;
  const mediaRows = input.media.flatMap((m, i) => {
    const colorId = m.colorName ? colorIds.get(m.colorName) ?? null : null;
    if (m.colorName && !colorId) return [];
    return [{ productId: id, mediaId: m.mediaId, colorId, kind: m.kind, role: m.role, autoplayMuted: m.autoplayMuted, loop: m.loop, sortOrder: m.sortOrder ?? i }];
  });
  if (mediaRows.length) await tx`insert into product_media ${tx(mediaRows as any)}`;

  // video placements driven by the product's main video
  await tx`delete from video_placements where product_id = ${id}`;
  const mainVideo = input.media.find((m) => m.kind === 'video' && m.role === 'showcase' && !m.colorName) ?? input.media.find((m) => m.kind === 'video');
  if (mainVideo) {
    const rows = [...new Set(['product_page', ...input.videoPlacements])].map((placement) => ({ videoMediaId: mainVideo.mediaId, placement, productId: id, title: input.title, createdBy: actor.id }));
    await tx`insert into video_placements ${tx(rows as any)}`;
  }

  // attributes
  await tx`delete from product_attributes where product_id = ${id}`;
  const defs = await tx`select id from attribute_definitions where category_id = ${input.categoryId}`;
  const allowed = new Set(defs.map((d) => d.id as string));
  const attrRows = Object.entries(input.attributes)
    .filter(([defId, value]) => allowed.has(defId) && value !== '' && !(Array.isArray(value) && value.length === 0))
    .map(([defId, value]) => ({ productId: id, attributeDefinitionId: defId, value: tx.json(value as any) }));
  if (attrRows.length) await tx`insert into product_attributes ${tx(attrRows as any)}`;

  // related / matching set (both directions)
  await tx`delete from product_relations where product_id = ${id}`;
  const related = [...new Set(input.relatedIds.filter((r) => r !== id))];
  if (related.length) {
    const pairs = related.flatMap((rid) => [{ productId: id, relatedProductId: rid, type: 'matching_set' }, { productId: rid, relatedProductId: id, type: 'matching_set' }]);
    await tx`insert into product_relations ${tx(pairs as any)} on conflict do nothing`;
  }
}

export function friendlyDbError(e: unknown): Error {
  const err = e as { code?: string; constraint_name?: string; detail?: string; message?: string };
  if (err.code === '23505') {
    if (err.constraint_name?.includes('sku')) return new Error(`That SKU is already used by another product. ${err.detail ?? ''}`);
    if (err.constraint_name?.includes('style_code')) return new Error('That style code is already used. Pick another.');
    if (err.constraint_name?.includes('slug')) return new Error('That URL slug is already used. Pick another.');
    return new Error(`Duplicate value: ${err.detail ?? err.message}`);
  }
  if (err.code === '23514') return new Error(`A value is out of range (${err.constraint_name}).`);
  return e instanceof Error ? e : new Error(String(e));
}

export type BulkAction =
  | 'activate' | 'deactivate' | 'set_new' | 'unset_new' | 'set_featured' | 'unset_featured'
  | 'set_bestseller' | 'unset_bestseller' | 'archive' | 'publish' | 'unpublish';

export async function bulkUpdate(ids: string[], action: BulkAction, actor: Actor & { role: Role }) {
  if (!ids.length) return { updated: 0, skipped: [] as string[] };
  const sets: Record<BulkAction, Record<string, unknown>> = {
    activate: { isActive: true }, deactivate: { isActive: false },
    set_new: { isNew: true }, unset_new: { isNew: false },
    set_featured: { isFeatured: true }, unset_featured: { isFeatured: false },
    set_bestseller: { isBestseller: true }, unset_bestseller: { isBestseller: false },
    archive: { status: 'archived', archivedAt: new Date().toISOString() },
    publish: { status: 'published' },
    unpublish: { status: 'draft', archivedAt: null },
  };
  let targetIds = ids;
  const skipped: string[] = [];
  if (action === 'publish') {
    targetIds = [];
    for (const id of ids) {
      const p = await getProductForEdit(id);
      if (!p) continue;
      const blockers = publishBlockers(await getChecklist(p.input));
      if (blockers.length) skipped.push(`${p.input.styleCode}: ${blockers.map((b) => b.label).join(', ')}`);
      else targetIds.push(id);
    }
  }
  if (!targetIds.length) return { updated: 0, skipped };
  const values = { ...sets[action], updatedBy: actor.id } as Record<string, unknown>;
  if (action === 'publish') values.publishAt = new Date().toISOString();
  await sql`update products set ${sql(values as any)}, version = version + 1 where id = any(${targetIds}::uuid[])`;
  await audit(sql, actor, `bulk:${action}`, 'products', targetIds.join(','), null, values);
  return { updated: targetIds.length, skipped };
}

/** Apply an offer % to selected products: price = MRP × (1 − %), flag as offer. Needs catalog.price. */
export async function bulkApplyDiscount(ids: string[], percent: number, actor: Actor) {
  if (percent < 1 || percent > 90) throw new Error('Offer % must be 1–90');
  await sql`update products set price = greatest(1, round(mrp * (100 - ${percent}) / 100.0)::int), is_offer = true,
              discount_override = null, version = version + 1, updated_by = ${actor.id}
            where id = any(${ids}::uuid[])`;
  await audit(sql, actor, 'bulk:discount', 'products', ids.join(','), null, { percent });
}

export async function duplicateProduct(id: string, actor: Actor & { role: Role }) {
  const p = await getProductForEdit(id);
  if (!p) throw new Error('Product not found');
  const code = await suggestStyleCode(p.input.categoryId);
  const slugBase = `${p.input.slug}-copy`;
  const [{ n }] = await sql`select count(*)::int as n from products where slug like ${slugBase + '%'}`;
  const slug = n ? `${slugBase}-${n + 1}` : slugBase;
  const input: ProductInput = {
    ...p.input,
    id: undefined,
    styleCode: code,
    slug,
    title: `${p.input.title} (copy)`.slice(0, 80),
    status: 'draft',
    publishAt: null,
    unpublishAt: null,
    colors: p.input.colors.map((c) => ({ ...c, id: undefined })),
    variants: p.input.variants.map((v) => ({ ...v, id: undefined, sku: `${v.sku}-C${code.slice(-3)}`, stockQty: 0 })),
    notification: { send: false, title: '', body: '', audience: 'all', when: 'publish' },
  };
  return saveProduct(input, actor, 'draft');
}

/**
 * Permanently delete products (with their colours, SKUs, stock history, links to photos, placements and reviews).
 * Photos and videos stay in the Media library. Past orders keep their own copy of name/SKU/price.
 */
export async function deleteProducts(ids: string[], actor: Actor) {
  if (!ids.length) return { deleted: 0, titles: [] as string[] };
  return sql.begin(async (tx) => {
    const rows = await tx`select id, style_code, slug, title, status from products where id = any(${ids}::uuid[]) for update`;
    if (!rows.length) return { deleted: 0, titles: [] as string[] };
    await tx`delete from products where id = any(${rows.map((r) => r.id)}::uuid[])`;
    for (const r of rows) await audit(tx, actor, 'delete', 'products', r.id, r, null);
    return { deleted: rows.length, titles: rows.map((r) => `${r.title} (${r.styleCode})`) };
  });
}
