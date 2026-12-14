'use server';
import { revalidatePath } from 'next/cache';
import { assertCan, requireAdmin } from '@/server/auth';
import { deleteMedia, listMedia, registerMedia, replaceMediaFile, updateMediaMeta, buildKey } from '@/server/repo/media';
import { storage, type Bucket } from '@/providers';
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
    const u = new URL(url);
    if (u.protocol !== 'https:') return { error: 'Only https:// URLs are allowed.' };
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname) || u.hostname.endsWith('.internal')) return { error: 'That address is not allowed.' };
    const res = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(15000) });
    if (!res.ok) return { error: `Could not download (HTTP ${res.status}).` };
    const type = (res.headers.get('content-type') ?? '').split(';')[0];
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return { error: 'The URL is not a JPG, PNG or WebP image.' };
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > 10 * 1024 * 1024) return { error: 'Image is larger than 10 MB.' };
    if (!sniff(buf, type)) return { error: 'File contents do not match an image.' };
    const bucket: Bucket = purpose === 'cms' ? 'cms-media' : 'product-images';
    const ext = type.split('/')[1].replace('jpeg', 'jpg');
    const key = buildKey('imports', `${u.pathname.split('/').pop()?.replace(/\.[a-z]+$/i, '') || 'image'}.${ext}`);
    await storage().putObject(bucket, key, buf, type);
    const media = await registerMedia({ kind: 'image', bucket, path: key, mime: type, sizeBytes: buf.length, originalName: u.pathname.split('/').pop() }, admin);
    return { media };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

function sniff(b: Uint8Array, type: string) {
  if (type === 'image/png') return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (type === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8;
  if (type === 'image/webp') return String.fromCharCode(...b.slice(8, 12)) === 'WEBP';
  return false;
}
