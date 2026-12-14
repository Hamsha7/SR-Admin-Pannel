import { sql } from '../db';
import { audit, type Actor } from '../audit';

export async function listVariants(f: { q?: string; state?: 'low' | 'out'; page?: number; perPage?: number }) {
  const perPage = Math.min(f.perPage ?? 50, 10000);
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  const rows = await sql`
    select v.id, v.sku, v.size, v.stock_qty, v.low_stock_threshold, v.is_active, v.updated_at,
           p.id as product_id, p.title, p.style_code, c.name as color, c.hex, count(*) over() as total
    from product_variants v join products p on p.id = v.product_id join product_colors c on c.id = v.color_id
    where p.status <> 'archived'
      and (${q}::text is null or v.sku ilike ${q} or p.title ilike ${q} or p.style_code ilike ${q})
      and (${f.state ?? null}::text is null
           or (${f.state ?? null} = 'out' and v.stock_qty = 0)
           or (${f.state ?? null} = 'low' and v.stock_qty > 0 and v.stock_qty <= v.low_stock_threshold))
    order by p.title, c.sort_order, array_position(p.sizes, v.size)
    limit ${perPage} offset ${(page - 1) * perPage}`;
  return { rows, total: Number(rows[0]?.total ?? 0), page, perPage };
}

export async function setStock(updates: { sku: string; stockQty: number; lowStockThreshold?: number }[], actor: Actor, reason = 'manual') {
  const result = { updated: 0, unknown: [] as string[], invalid: [] as string[] };
  await sql.begin(async (tx) => {
    for (const u of updates) {
      if (!Number.isInteger(u.stockQty) || u.stockQty < 0) {
        result.invalid.push(u.sku);
        continue;
      }
      const [v] = await tx`select id, stock_qty, low_stock_threshold from product_variants where sku = ${u.sku} for update`;
      if (!v) {
        result.unknown.push(u.sku);
        continue;
      }
      const threshold = u.lowStockThreshold ?? v.lowStockThreshold;
      if (v.stockQty === u.stockQty && threshold === v.lowStockThreshold) continue;
      await tx`update product_variants set stock_qty = ${u.stockQty}, low_stock_threshold = ${threshold} where id = ${v.id}`;
      if (v.stockQty !== u.stockQty) {
        await tx`insert into stock_movements (variant_id, sku, old_qty, new_qty, reason, actor_id)
                 values (${v.id}, ${u.sku}, ${v.stockQty}, ${u.stockQty}, ${reason}, ${actor.id})`;
      }
      result.updated++;
    }
    if (result.updated) await audit(tx, actor, 'stock', 'product_variants', null, null, { reason, count: result.updated });
  });
  return result;
}

export async function stockHistory(limit = 100) {
  return sql`select sm.*, a.email as actor_email from stock_movements sm left join admin_users a on a.user_id = sm.actor_id
             order by sm.at desc limit ${limit}`;
}
