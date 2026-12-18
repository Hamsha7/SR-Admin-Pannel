'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { assertCan } from '@/server/auth';
import { applyOffer, deleteOffer, offerPrice, offerScopeProducts, revertOffer, saveOffer } from '@/server/repo/promotions';
import { fromLocalInput } from '@/lib/format';

const schema = z.object({
  name: z.string().trim().min(2),
  scope: z.enum(['product', 'category', 'department', 'all']),
  scopeIds: z.array(z.string().uuid()),
  discountType: z.enum(['percent', 'flat']),
  discountPercent: z.number().int().min(1).max(90).nullable(),
  flatAmount: z.number().int().min(1).nullable(),
  badgeText: z.string().max(40).nullable(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
}).refine((o) => (o.discountType === 'percent' ? !!o.discountPercent : !!o.flatAmount), { message: 'Enter the discount amount' })
  .refine((o) => o.scope === 'all' || o.scopeIds.length > 0, { message: 'Pick at least one product / category / department' });

function parse(f: Record<string, any>) {
  return schema.safeParse({
    name: f.name, scope: f.scope, scopeIds: f.scopeIds ?? [], discountType: f.discountType,
    discountPercent: f.discountPercent ? Number(f.discountPercent) : null, flatAmount: f.flatAmount ? Number(f.flatAmount) : null,
    badgeText: f.badgeText || null, startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt),
  });
}

export async function previewOfferAction(f: Record<string, any>): Promise<{ error?: string; rows?: any[] }> {
  try {
    await assertCan('catalog.price');
    const p = parse(f);
    if (!p.success) return { error: p.error.issues.map((i) => i.message).join('; ') };
    const rows = await offerScopeProducts(p.data);
    return { rows: rows.map((r: any) => ({ id: r.id, title: r.title, styleCode: r.styleCode, mrp: r.mrp, price: r.price, newPrice: offerPrice(r.mrp, p.data) })) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function saveOfferAction(id: string | null, f: Record<string, any>) {
  try {
    const admin = await assertCan('catalog.price');
    const p = parse(f);
    if (!p.success) return { error: p.error.issues.map((i) => i.message).join('; ') };
    const newId = await saveOffer({ id: id ?? undefined, ...p.data }, admin);
    revalidatePath('/offers');
    return { id: newId };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function applyOfferAction(id: string) {
  try {
    const admin = await assertCan('catalog.price');
    const n = await applyOffer(id, admin);
    revalidatePath('/offers');
    return { message: `Applied to ${n} products.` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
export async function revertOfferAction(id: string) {
  try {
    const admin = await assertCan('catalog.price');
    await revertOffer(id, admin);
    revalidatePath('/offers');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}
export async function deleteOfferAction(id: string) {
  try {
    const admin = await assertCan('catalog.price');
    await deleteOffer(id, admin);
    revalidatePath('/offers');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}
