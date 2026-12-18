'use server';
import { revalidatePath } from 'next/cache';
import { assertCan, requireAdmin } from '@/server/auth';
import { deleteMedia, importImageFromUrl, listMedia, replaceMediaFile, updateMediaMeta } from '@/server/repo/media';
import type { Bucket } from '@/providers';
import { sql } from '@/server/db';

export async function listMediaAction(f: { q?: string; kind?: string; page?: number }) {
  await requireAdmin();
  const res = await listMedia(f);
  return JSON.parse(JSON.stringify(res));
}

export async function updateMediaMetaAction(id: string, altText: string, tags: string[]) {
  try {
    const admin = await assertCan('media.write');
    await updateMediaMeta(id, { altText, tags }, admin);
    revalidatePath('/media');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function deleteMediaAction(id: string) {
  try {
    const admin = await assertCan('media.write');
    await deleteMedia(id, admin);
    revalidatePath('/media');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Point media `id` at the file just uploaded as `tempId` (every product/banner using `id` follows), then drop the temp record. */
export async function replaceMediaAction(id: string, tempId: string) {
  try {
    const admin = await assertCan('media.write');
    const [t] = await sql`select * from media where id = ${tempId}`;
    if (!t) return { error: 'Upload not found' };
    const [orig] = await sql`select kind, bucket from media where id = ${id}`;
    if (!orig || orig.kind !== t.kind || orig.bucket !== t.bucket) return { error: 'The new file must be the same type as the old one.' };
    await sql`delete from media where id = ${tempId}`;
    await replaceMediaFile(id, { path: t.path, mime: t.mime, sizeBytes: Number(t.sizeBytes), width: t.width, height: t.height, durationSec: t.durationSec, aspectRatio: t.aspectRatio, originalName: t.originalName }, admin);
    revalidatePath('/media');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** "Paste HTTPS URL": copies the image into our storage (we never store third-party URLs). */
export async function importFromUrlAction(url: string, purpose: 'product' | 'cms') {
  try {
    const admin = await assertCan('media.write');
    const bucket: Bucket = purpose === 'cms' ? 'cms-media' : 'product-images';
    const media = await importImageFromUrl(url, { bucket, folder: 'imports' }, admin);
    return { media };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
