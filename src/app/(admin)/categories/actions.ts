'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { assertCan } from '@/server/auth';
import { deleteTaxonomy, moveSortOrder, upsertTaxonomy } from '@/server/repo/taxonomy';

const key = z.string().trim().regex(/^[a-z0-9-]+$/, 'Lowercase letters, digits and dashes');
const uuidOrNull = z.string().uuid().nullable().or(z.literal('').transform(() => null));
const list = z.union([z.array(z.string()), z.string()]).transform((v) => (Array.isArray(v) ? v : v.split(',')).map((s) => s.trim()).filter(Boolean));

const SCHEMAS = {
  departments: z.object({ key, label: z.string().trim().min(1), isActive: z.boolean() }),
  categories: z.object({
    departmentId: z.string().uuid(), key, label: z.string().trim().min(1), appCategoryKey: key, stylePrefix: z.string().trim().toUpperCase().regex(/^[A-Z]{2,4}$/, '2–4 capital letters'),
    sizeSystemId: uuidOrNull, defaultReturnRuleId: uuidOrNull, bannerMediaId: uuidOrNull, isActive: z.boolean(),
  }),
  garment_types: z.object({ categoryId: z.string().uuid(), label: z.string().trim().min(1), appSubcategory: z.string().trim().min(1) }),
  size_systems: z.object({ name: z.string().trim().regex(/^[a-z0-9_]+$/, 'lowercase_with_underscores'), label: z.string().trim().min(1), sizes: list }),
  attribute_definitions: z.object({
    categoryId: z.string().uuid(), key: z.string().trim().regex(/^[a-z0-9_]+$/), label: z.string().trim().min(1),
    inputType: z.enum(['select', 'multiselect', 'text', 'number']), options: list, required: z.boolean(),
  }),
  return_rules: z.object({
    label: z.string().trim().min(1), type: z.enum(['returnable', 'sealed_only', 'non_returnable']),
    windowDays: z.union([z.literal(7), z.literal(14), z.null()]).or(z.coerce.number().pipe(z.union([z.literal(7), z.literal(14)]))).or(z.literal('').transform(() => null)),
    exchangeAllowed: z.boolean(), customerText: z.string().trim().min(1),
  }).refine((r) => (r.type === 'returnable') === (r.windowDays !== null), { message: 'Returnable rules need a 7 or 14 day window; other rules must have none.' }),
  brands: z.object({ name: z.string().trim().min(1), isActive: z.boolean() }),
} as const;
type Table = keyof typeof SCHEMAS;

export async function saveTaxonomyAction(table: Table, id: string | null, values: Record<string, unknown>) {
  try {
    const admin = await assertCan('catalog.write');
    const parsed = SCHEMAS[table].safeParse(values);
    if (!parsed.success) return { error: parsed.error.issues.map((i) => `${i.path.join('.') || 'form'}: ${i.message}`).join('; ') };
    await upsertTaxonomy(table, parsed.data as Record<string, unknown>, admin, id ?? undefined);
    revalidatePath('/categories');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function deleteTaxonomyAction(table: Table, id: string) {
  try {
    const admin = await assertCan('catalog.write');
    await deleteTaxonomy(table, id, admin);
    revalidatePath('/categories');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function moveAction(table: 'departments' | 'categories' | 'garment_types' | 'attribute_definitions' | 'return_rules' | 'brands', id: string, dir: -1 | 1, scope?: { column: string; value: string }) {
  try {
    await assertCan('catalog.write');
    await moveSortOrder(table, id, dir, scope);
    revalidatePath('/categories');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}
