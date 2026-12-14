import { sql } from '../db';
import { audit, type Actor } from '../audit';
import { friendlyDbError } from './products';
import type { CouponInput } from '@/shared/schemas';

export async function listCoupons() {
  return sql`select * from coupons order by is_active desc, code`;
}

export async function saveCoupon(c: CouponInput, actor: Actor) {
  const values = {
    code: c.code, discountType: c.discountType, amount: c.discountType === 'flat' ? c.amount : 0,
    percent: c.discountType === 'percent' ? c.percent : null, discountText: c.discountText, minOrder: c.minOrder,
    maxDiscount: c.maxDiscount, description: c.description, startsAt: c.startsAt, endsAt: c.endsAt,
    usageLimit: c.usageLimit, perUserLimit: c.perUserLimit, isActive: c.isActive, updatedBy: actor.id,
  };
  try {
    if (c.id) {
      const [before] = await sql`select * from coupons where id = ${c.id}`;
      await sql`update coupons set ${sql(values as any)} where id = ${c.id}`;
      await audit(sql, actor, 'update', 'coupons', c.id, before, values);
      return c.id;
    }
    const [r] = await sql`insert into coupons ${sql({ ...values, createdBy: actor.id } as any)} returning id`;
    await audit(sql, actor, 'create', 'coupons', r.id as string, null, values);
    return r.id as string;
  } catch (e) {
    throw friendlyDbError(e);
  }
}

export async function deleteCoupon(id: string, actor: Actor) {
  const [before] = await sql`delete from coupons where id = ${id} returning *`;
  await audit(sql, actor, 'delete', 'coupons', id, before, null);
}

// ---------- offers ----------
export async function listOffers() {
  return sql`select o.*, (select count(*)::int from offer_products op where op.offer_id = o.id) as product_count from offers o order by created_at desc`;
}

export interface OfferInput {
  id?: string;
  name: string;
  scope: 'product' | 'category' | 'department' | 'all';
  scopeIds: string[];
  discountType: 'percent' | 'flat';
  discountPercent: number | null;
  flatAmount: number | null;
  badgeText: string | null;
  startsAt: string | null;
  endsAt: string | null;
}

export async function saveOffer(o: OfferInput, actor: Actor) {
  const values = { ...o, id: undefined, updatedBy: actor.id };
  delete (values as any).id;
  if (o.id) {
    await sql`update offers set ${sql(values as any)} where id = ${o.id} and status = 'draft'`;
    await audit(sql, actor, 'update', 'offers', o.id, null, values);
    return o.id;
  }
  const [r] = await sql`insert into offers ${sql({ ...values, createdBy: actor.id } as any)} returning id`;
  await audit(sql, actor, 'create', 'offers', r.id as string, null, values);
  return r.id as string;
}

/** Products an offer would touch. */
export async function offerScopeProducts(o: Pick<OfferInput, 'scope' | 'scopeIds'>) {
  return sql`
    select p.id, p.title, p.style_code, p.price, p.mrp, p.discount_percent from products p
    where p.status <> 'archived'
      and (${o.scope} = 'all'
        or (${o.scope} = 'product' and p.id = any(${o.scopeIds}::uuid[]))
        or (${o.scope} = 'category' and p.category_id = any(${o.scopeIds}::uuid[]))
        or (${o.scope} = 'department' and p.department_id = any(${o.scopeIds}::uuid[])))
    order by p.title`;
}

export function offerPrice(mrp: number, o: Pick<OfferInput, 'discountType' | 'discountPercent' | 'flatAmount'>) {
  if (o.discountType === 'percent') return Math.max(1, Math.round((mrp * (100 - (o.discountPercent ?? 0))) / 100));
  return Math.max(1, mrp - (o.flatAmount ?? 0));
}

/** Apply: price = offer price off MRP, flag as offer, set badge; remembers previous values so it can be reverted. */
export async function applyOffer(id: string, actor: Actor) {
  return sql.begin(async (tx) => {
    const [o] = await tx`select * from offers where id = ${id} for update`;
    if (!o || o.status === 'applied') throw new Error('Offer not found or already applied.');
    const products = await offerScopeProducts(o as any);
    for (const p of products) {
      const [cur] = await tx`select price, badge_text, is_offer from products where id = ${p.id}`;
      await tx`insert into offer_products (offer_id, product_id, previous_price, previous_badge, previous_is_offer)
               values (${id}, ${p.id}, ${cur.price}, ${cur.badgeText}, ${cur.isOffer}) on conflict do nothing`;
      await tx`update products set price = ${offerPrice(p.mrp, o as any)}, is_offer = true, discount_override = null,
                 badge_text = coalesce(${o.badgeText}, badge_text), version = version + 1, updated_by = ${actor.id}
               where id = ${p.id}`;
    }
    await tx`update offers set status = 'applied', applied_at = now() where id = ${id}`;
    await audit(tx, actor, 'apply', 'offers', id, null, { products: products.length });
    return products.length;
  });
}

export async function revertOffer(id: string, actor: Actor) {
  return sql.begin(async (tx) => {
    const rows = await tx`select * from offer_products where offer_id = ${id}`;
    for (const r of rows) {
      await tx`update products set price = least(mrp, ${r.previousPrice}), badge_text = ${r.previousBadge}, is_offer = ${r.previousIsOffer},
                 version = version + 1, updated_by = ${actor.id} where id = ${r.productId}`;
    }
    await tx`delete from offer_products where offer_id = ${id}`;
    await tx`update offers set status = 'reverted', reverted_at = now() where id = ${id}`;
    await audit(tx, actor, 'revert', 'offers', id, null, { products: rows.length });
    return rows.length;
  });
}

export async function deleteOffer(id: string, actor: Actor) {
  const [o] = await sql`select status from offers where id = ${id}`;
  if (o?.status === 'applied') throw new Error('Revert the offer before deleting it.');
  await sql`delete from offers where id = ${id}`;
  await audit(sql, actor, 'delete', 'offers', id);
}
