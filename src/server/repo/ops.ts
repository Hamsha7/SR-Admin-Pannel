import { sql } from '../db';
import { audit, type Actor } from '../audit';
import type { StoreSettingsInput } from '@/shared/schemas';

// ---------- reviews ----------
export async function listReviews(f: { status?: string; rating?: number; q?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  const rows = await sql`
    select r.*, p.title as product_title, p.style_code, count(*) over() as total
    from reviews r join products p on p.id = r.product_id
    where (${f.status ?? null}::text is null or r.status = ${f.status ?? null})
      and (${f.rating ?? null}::int is null or r.rating = ${f.rating ?? null})
      and (${q}::text is null or p.title ilike ${q} or r.text ilike ${q} or r.author_name ilike ${q})
    order by (r.status = 'pending') desc, r.created_at desc limit 30 offset ${(page - 1) * 30}`;
  return { rows, total: Number(rows[0]?.total ?? 0), page };
}

/** Recompute rating_avg / review_count / recommend % from approved reviews. */
export async function refreshProductRating(productId: string) {
  await sql`
    update products p set
      rating_avg = coalesce(round(((p.base_rating * p.base_review_count) + coalesce(s.total, 0))::numeric / nullif(p.base_review_count + s.n, 0), 2), 0),
      review_count = p.base_review_count + s.n,
      recommend_percent = coalesce((select round(100.0 * count(*) filter (where rating >= 4) / nullif(count(*), 0))
                                    from reviews where product_id = p.id and status = 'approved'), p.recommend_percent)
    from (select count(*)::int as n, sum(rating)::int as total from reviews where product_id = ${productId} and status = 'approved') s
    where p.id = ${productId}`;
}

export async function moderateReview(id: string, status: 'approved' | 'rejected' | 'pending', reply: string | null, actor: Actor) {
  const [r] = await sql`update reviews set status = ${status}, admin_reply = coalesce(${reply}, admin_reply), updated_by = ${actor.id}
                        where id = ${id} returning product_id`;
  if (r) await refreshProductRating(r.productId);
  await audit(sql, actor, `review:${status}`, 'reviews', id, null, { reply });
}

export interface ReviewInput {
  productId: string; authorName: string; city: string | null; size: string | null; shade: string | null;
  rating: number; headline: string | null; text: string; verified: boolean; status: 'pending' | 'approved' | 'rejected'; adminReply: string | null;
}

export async function saveReview(id: string | null, v: ReviewInput, actor: Actor) {
  const row = { ...v, updatedBy: actor.id };
  let before: any = null;
  let savedId = id;
  if (id) {
    [before] = await sql`select * from reviews where id = ${id}`;
    if (!before) throw new Error('Review not found');
    await sql`update reviews set ${sql(row as any)} where id = ${id}`;
  } else {
    const [r] = await sql`insert into reviews ${sql(row as any)} returning id`;
    savedId = r.id;
  }
  await refreshProductRating(v.productId);
  if (before && before.productId !== v.productId) await refreshProductRating(before.productId);
  await audit(sql, actor, id ? 'update' : 'create', 'reviews', savedId!, before, v);
  return savedId!;
}

export async function deleteReview(id: string, actor: Actor) {
  const [r] = await sql`delete from reviews where id = ${id} returning *`;
  if (!r) return;
  await refreshProductRating(r.productId);
  await audit(sql, actor, 'delete', 'reviews', id, r, null);
}

// ---------- orders / returns / customers ----------
export async function listOrders(f: { status?: string; q?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  const rows = await sql`
    select o.*, c.name as customer_name, (select count(*)::int from order_items i where i.order_id = o.id) as item_count, count(*) over() as total
    from orders o left join customers c on c.id = o.customer_id
    where (${f.status ?? null}::text is null or o.status = ${f.status ?? null})
      and (${q}::text is null or o.order_number ilike ${q} or c.name ilike ${q} or o.awb ilike ${q})
    order by o.placed_at desc limit 30 offset ${(page - 1) * 30}`;
  return { rows, total: Number(rows[0]?.total ?? 0), page };
}

export async function getOrder(id: string) {
  const [o] = await sql`select o.*, c.name as customer_name, c.email as customer_email, c.phone as customer_phone
                        from orders o left join customers c on c.id = o.customer_id where o.id = ${id}`;
  if (!o) return null;
  const items = await sql`
    select i.*, r.label as return_rule, r.type as return_type, r.window_days
    from order_items i left join products p on p.id = i.product_id left join return_rules r on r.id = p.return_rule_id
    where i.order_id = ${id}`;
  const returns = await sql`select * from return_requests where order_id = ${id} order by created_at desc`;
  return { order: o, items, returns };
}

export async function updateOrder(id: string, values: { status?: string; courierName?: string | null; awb?: string | null }, actor: Actor) {
  const [before] = await sql`select status, courier_name, awb from orders where id = ${id}`;
  const v: Record<string, unknown> = { ...values, updatedBy: actor.id };
  if (values.status === 'DELIVERED') v.deliveredAt = new Date().toISOString();
  await sql`update orders set ${sql(v as any)} where id = ${id}`;
  await audit(sql, actor, 'update', 'orders', id, before, values);
}

export async function listReturns(status?: string) {
  return sql`
    select rr.*, o.order_number, i.title, i.size, i.color, r.type as rule_type, r.window_days, r.label as rule_label, o.delivered_at
    from return_requests rr join orders o on o.id = rr.order_id left join order_items i on i.id = rr.order_item_id
    left join products p on p.id = i.product_id left join return_rules r on r.id = p.return_rule_id
    where (${status ?? null}::text is null or rr.status = ${status ?? null})
    order by rr.created_at desc`;
}

/** Approve/reject a return. Approving is refused when the product's return rule doesn't allow it. */
export async function decideReturn(id: string, decision: 'approved' | 'rejected' | 'completed', note: string | null, actor: Actor) {
  const [rr] = await sql`
    select rr.*, r.type as rule_type, r.window_days, o.delivered_at
    from return_requests rr join orders o on o.id = rr.order_id left join order_items i on i.id = rr.order_item_id
    left join products p on p.id = i.product_id left join return_rules r on r.id = p.return_rule_id
    where rr.id = ${id}`;
  if (!rr) throw new Error('Return request not found');
  if (decision === 'approved') {
    if (rr.ruleType && rr.ruleType !== 'returnable') throw new Error('This product is sealed-only / non-returnable once opened. Reject it, or override in notes if the seal is intact.');
    if (rr.windowDays && rr.deliveredAt) {
      const days = (new Date(rr.createdAt).getTime() - new Date(rr.deliveredAt).getTime()) / 86400000;
      if (days > rr.windowDays) throw new Error(`Requested after the ${rr.windowDays}-day window.`);
    }
  }
  await sql`update return_requests set status = ${decision}, decision_note = ${note}, decided_by = ${actor.id}, decided_at = now() where id = ${id}`;
  await audit(sql, actor, `return:${decision}`, 'return_requests', id, null, { note });
}

export async function listCustomers(q?: string) {
  const like = q?.trim() ? `%${q.trim()}%` : null;
  return sql`
    select c.*, (select count(*)::int from orders o where o.customer_id = c.id) as order_count,
           (select coalesce(sum(total), 0)::int from orders o where o.customer_id = c.id and o.status <> 'CANCELLED') as lifetime_value
    from customers c where (${like}::text is null or c.name ilike ${like} or c.email ilike ${like} or c.phone ilike ${like})
    order by c.created_at desc limit 200`;
}

// ---------- settings ----------
export async function getSettings() {
  const [s] = await sql`select * from store_settings where id = 1`;
  return s;
}

export async function saveSettings(v: StoreSettingsInput, actor: Actor) {
  const before = await getSettings();
  await sql`update store_settings set ${sql({ ...v, updatedBy: actor.id } as any)} where id = 1`;
  await audit(sql, actor, 'update', 'store_settings', '1', before, v);
}

// ---------- admin users ----------
export async function listAdmins() {
  return sql`select * from admin_users order by created_at`;
}

export async function upsertAdmin(v: { userId: string; email: string; name: string; role: string; isActive: boolean }, actor: Actor) {
  await sql`insert into admin_users (user_id, email, name, role, is_active, created_by)
            values (${v.userId}, ${v.email}, ${v.name}, ${v.role}, ${v.isActive}, ${actor.id})
            on conflict (user_id) do update set name = excluded.name, role = excluded.role, is_active = excluded.is_active, updated_by = ${actor.id}`;
  await audit(sql, actor, 'upsert', 'admin_users', v.userId, null, { email: v.email, role: v.role, isActive: v.isActive });
}

export async function listAudit(f: { entity?: string; q?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  const rows = await sql`
    select *, count(*) over() as total from audit_log
    where (${f.entity ?? null}::text is null or entity = ${f.entity ?? null})
      and (${q}::text is null or actor_email ilike ${q} or entity_id ilike ${q} or action ilike ${q})
    order by at desc limit 50 offset ${(page - 1) * 50}`;
  return { rows, total: Number(rows[0]?.total ?? 0), page };
}

// ---------- dashboard ----------
export async function dashboardStats() {
  const [s] = await sql`
    select
      (select count(*) from live_products)::int as live_products,
      (select count(*) from products where status = 'draft' and archived_at is null)::int as drafts,
      (select count(*) from product_variants v join products p on p.id = v.product_id where v.is_active and v.stock_qty = 0 and p.status <> 'archived')::int as out_of_stock,
      (select count(*) from product_variants v join products p on p.id = v.product_id where v.is_active and v.stock_qty > 0 and v.stock_qty <= v.low_stock_threshold and p.status <> 'archived')::int as low_stock,
      (select count(*) from products p where p.status <> 'archived' and (
          not exists (select 1 from product_media pm where pm.product_id = p.id and pm.kind = 'image' and pm.role = 'main')
          or exists (select 1 from product_media pm join media m on m.id = pm.media_id where pm.product_id = p.id and m.needs_photo)
          or exists (select 1 from product_colors c where c.product_id = p.id and not exists (
               select 1 from product_media pm where pm.color_id = c.id and pm.kind = 'image' and pm.role in ('front','main')))
      ))::int as missing_media,
      (select count(*) from products where status = 'scheduled' and publish_at between now() and now() + interval '7 days')::int
        + (select count(*) from page_sections where starts_at between now() and now() + interval '7 days')::int as scheduled_7d,
      (select count(*) from reviews where status = 'pending')::int as pending_reviews,
      (select count(*) from return_requests where status = 'requested')::int as open_returns,
      (select value from app_meta where key = 'catalog_version')::int as catalog_version`;
  const upcoming = await sql`
    select 'product' as kind, id, title as label, publish_at as at from products where status = 'scheduled' and publish_at > now()
    union all
    select 'section', id, coalesce(title, section_type) || ' (' || page || ')', starts_at from page_sections where starts_at > now()
    order by at limit 8`;
  const recent = await sql`select * from audit_log order by at desc limit 8`;
  return { stats: s, upcoming, recent };
}
