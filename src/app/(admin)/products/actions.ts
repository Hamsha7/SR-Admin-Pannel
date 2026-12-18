'use server';
import { revalidatePath } from 'next/cache';
import { assertCan } from '@/server/auth';
import {
  bulkApplyDiscount, bulkUpdate, deleteProducts, duplicateProduct, getChecklist, PublishBlockedError, saveProduct, suggestStyleCode, type BulkAction, type SaveIntent,
} from '@/server/repo/products';
import { createUploadTarget, registerMedia, type NewMedia } from '@/server/repo/media';
import { productInputSchema, type ProductInput } from '@/shared/schemas';
import { can } from '@/shared/permissions';
import type { Bucket } from '@/providers';

export type SaveResult = { ok: true; id: string; status: string } | { ok: false; error: string; blockers?: string[]; fieldErrors?: Record<string, string> };

export async function saveProductAction(raw: unknown, intent: SaveIntent): Promise<SaveResult> {
  try {
    const admin = await assertCan('catalog.write');
    const parsed = productInputSchema.safeParse(raw);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const i of parsed.error.issues) fieldErrors[i.path.join('.')] ??= i.message;
      return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors };
    }
    const res = await saveProduct(parsed.data, admin, intent);
    revalidatePath('/products');
    return { ok: true, id: res.id, status: res.status };
  } catch (e) {
    if (e instanceof PublishBlockedError) return { ok: false, error: 'Publishing is blocked until the required items are complete.', blockers: e.blockers };
    return { ok: false, error: (e as Error).message };
  }
}

export async function checklistAction(input: Partial<ProductInput>) {
  await assertCan('catalog.write');
  return getChecklist(input);
}

export async function suggestStyleCodeAction(categoryId: string) {
  await assertCan('catalog.write');
  return suggestStyleCode(categoryId);
}

export async function bulkAction(ids: string[], action: BulkAction | 'discount' | 'duplicate', percent?: number) {
  try {
    if (action === 'discount') {
      const admin = await assertCan('catalog.price');
      await bulkApplyDiscount(ids, Number(percent), admin);
      revalidatePath('/products');
      return { message: `Applied ${percent}% off MRP to ${ids.length} products.` };
    }
    const admin = await assertCan('catalog.write');
    if (action === 'duplicate') {
      if (!can(admin.role, 'catalog.price')) throw new Error('Your role can’t create products.');
      for (const id of ids) await duplicateProduct(id, admin);
      revalidatePath('/products');
      return { message: `Duplicated ${ids.length} product(s) as drafts.` };
    }
    const res = await bulkUpdate(ids, action, admin);
    revalidatePath('/products');
    return {
      message: `Updated ${res.updated} product(s).`,
      error: res.skipped.length ? `Not published (incomplete): ${res.skipped.join(' · ')}` : undefined,
    };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Permanent delete. Same people who can create products (catalog + price rights). */
export async function deleteProductsAction(ids: string[]) {
  try {
    const admin = await assertCan('catalog.write');
    if (!can(admin.role, 'catalog.price')) throw new Error('Your role can’t delete products. Ask an admin, or archive it instead.');
    const res = await deleteProducts(ids, admin);
    revalidatePath('/products');
    revalidatePath('/');
    return { message: `Deleted ${res.deleted} product(s): ${res.titles.join(', ')}.` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

// ---------- uploads (shared by the product editor, media library and CMS) ----------
const ALLOWED: Record<string, { bucket: Bucket; kind: 'image' | 'video'; max: number }> = {
  'image/jpeg': { bucket: 'product-images', kind: 'image', max: 10 * 1024 * 1024 },
  'image/png': { bucket: 'product-images', kind: 'image', max: 10 * 1024 * 1024 },
  'image/webp': { bucket: 'product-images', kind: 'image', max: 10 * 1024 * 1024 },
  'video/mp4': { bucket: 'product-videos', kind: 'video', max: 50 * 1024 * 1024 },
  'video/quicktime': { bucket: 'product-videos', kind: 'video', max: 50 * 1024 * 1024 },
};

export async function getUploadTargetAction(input: { filename: string; contentType: string; size: number; folder: string; purpose: 'product' | 'cms' | 'poster' }) {
  try {
    await assertCan('media.write');
    const rule = ALLOWED[input.contentType];
    if (!rule) return { error: 'Only JPG, PNG, WebP images and MP4/MOV videos are allowed.' };
    if (input.purpose === 'poster' && rule.kind !== 'image') return { error: 'Poster must be an image.' };
    if (input.size > rule.max) return { error: `File is too large (max ${rule.max / 1024 / 1024} MB).` };
    const bucket: Bucket = input.purpose === 'cms' && rule.kind === 'image' ? 'cms-media' : input.purpose === 'poster' ? 'product-images' : rule.bucket;
    const folder = input.folder.replace(/[^a-z0-9/_-]/gi, '').slice(0, 120) || 'uploads';
    const t = await createUploadTarget(bucket, folder, input.filename, input.contentType);
    return { bucket, ...t };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function registerMediaAction(m: NewMedia) {
  try {
    const admin = await assertCan('media.write');
    if (!ALLOWED[m.mime]) return { error: 'Unsupported file type.' };
    return { media: await registerMedia(m, admin) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
