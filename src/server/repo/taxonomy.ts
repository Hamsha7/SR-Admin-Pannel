import { sql } from '../db';
import { audit, type Actor } from '../audit';
import { urlFor } from '../media-url';
import { friendlyDbError } from './products';

export async function taxonomyOverview() {
  const [departments, categories, garmentTypes, sizeSystems, attributes, returnRules, brands] = await Promise.all([
    sql`select d.*, (select count(*)::int from categories c where c.department_id = d.id) as category_count from departments d order by sort_order`,
    sql`select c.*, d.label as department_label, s.label as size_system_label, r.label as return_rule_label, m.bucket, m.path,
          (select count(*)::int from products p where p.category_id = c.id and p.status <> 'archived') as product_count
        from categories c join departments d on d.id = c.department_id
        left join size_systems s on s.id = c.size_system_id left join return_rules r on r.id = c.default_return_rule_id
        left join media m on m.id = c.banner_media_id
        where c.archived_at is null order by d.sort_order, c.sort_order`,
    sql`select * from garment_types order by sort_order, label`,
    sql`select s.*, (select count(*)::int from categories c where c.size_system_id = s.id) as used_by from size_systems s order by label`,
    sql`select * from attribute_definitions order by sort_order`,
    sql`select r.*, (select count(*)::int from products p where p.return_rule_id = r.id) as used_by from return_rules r order by sort_order`,
    sql`select * from brands order by sort_order, name`,
  ]);
  return {
    departments, garmentTypes, sizeSystems, attributes, returnRules, brands,
    categories: categories.map((c: any) => ({ ...c, bannerUrl: c.path ? urlFor(c.bucket, c.path, 'thumb') : null })),
  };
}

type Table = 'departments' | 'categories' | 'garment_types' | 'size_systems' | 'attribute_definitions' | 'return_rules' | 'brands';
const TABLES: Table[] = ['departments', 'categories', 'garment_types', 'size_systems', 'attribute_definitions', 'return_rules', 'brands'];

export async function upsertTaxonomy(table: Table, values: Record<string, unknown>, actor: Actor, id?: string) {
  if (!TABLES.includes(table)) throw new Error('bad table');
  try {
    if (id) {
      const [before] = await sql`select * from ${sql(table)} where id = ${id}`;
      await sql`update ${sql(table)} set ${sql({ ...values, updatedBy: actor.id } as any)} where id = ${id}`;
      await audit(sql, actor, 'update', table, id, before, values);
      return id;
    }
    const [r] = await sql`insert into ${sql(table)} ${sql({ ...values, createdBy: actor.id } as any)} returning id`;
    await audit(sql, actor, 'create', table, r.id as string, null, values);
    return r.id as string;
  } catch (e) {
    throw friendlyDbError(e);
  }
}

export async function deleteTaxonomy(table: Table, id: string, actor: Actor) {
  if (!TABLES.includes(table)) throw new Error('bad table');
  const [before] = await sql`select * from ${sql(table)} where id = ${id}`;
  try {
    if (table === 'categories') {
      const [{ n }] = await sql`select count(*)::int as n from products where category_id = ${id} and status <> 'archived'`;
      if (n) throw new Error(`This category still has ${n} products. Move or archive them first.`);
      await sql`update categories set archived_at = now(), is_active = false where id = ${id}`;
    } else {
      await sql`delete from ${sql(table)} where id = ${id}`;
    }
  } catch (e) {
    const err = e as { code?: string };
    if (err.code === '23503') throw new Error('This is still in use (by a product or category), so it can’t be deleted.');
    throw e;
  }
  await audit(sql, actor, 'delete', table, id, before, null);
}

export async function moveSortOrder(table: 'departments' | 'categories' | 'garment_types' | 'attribute_definitions' | 'return_rules' | 'brands', id: string, dir: -1 | 1, scope?: { column: string; value: string }) {
  const rows = scope
    ? await sql`select id from ${sql(table)} where ${sql(scope.column)} = ${scope.value} order by sort_order, id`
    : await sql`select id from ${sql(table)} order by sort_order, id`;
  const ids = rows.map((r) => r.id as string);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await sql.begin(async (tx) => {
    for (const [k, rid] of ids.entries()) await tx`update ${tx(table)} set sort_order = ${k} where id = ${rid}`;
  });
}
