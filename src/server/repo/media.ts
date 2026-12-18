import { sql } from '../db';
import { audit, type Actor } from '../audit';
import { storage, type Bucket } from '@/providers';
import { mediaRowToEditor } from './products';

const USAGE = `
  (select count(*) from product_media pm where pm.media_id = m.id)::int as product_uses,
  ((select count(*) from page_sections s where s.media_id = m.id or s.video_media_id = m.id)
   + (select count(*) from categories c where c.banner_media_id = m.id)
   + (select count(*) from collections co where co.cover_media_id = m.id))::int as content_uses,
  (select count(*) from video_placements vp where vp.video_media_id = m.id)::int as placement_uses,
  (select count(*) from notifications n where n.image_media_id = m.id)::int as notification_uses`;

export async function listMedia(f: { q?: string; kind?: string; bucket?: string; page?: number; needsPhoto?: boolean }) {
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  const rows = await sql.unsafe(
    `select m.*, p.bucket as poster_bucket, p.path as poster_path, ${USAGE}, count(*) over() as total
     from media m left join media p on p.id = m.poster_media_id
     where m.archived_at is null
       and ($1::text is null or m.path ilike $1 or m.original_name ilike $1 or m.alt_text ilike $1 or array_to_string(m.tags, ' ') ilike $1)
       and ($2::text is null or m.kind = $2)
       and ($3::text is null or m.bucket = $3)
       and ($4::boolean is null or m.needs_photo = $4)
     order by m.created_at desc limit 48 offset $5`,
    [q, f.kind ?? null, f.bucket ?? null, f.needsPhoto ?? null, (page - 1) * 48],
  );
  return {
    total: Number(rows[0]?.total ?? 0),
    page,
    rows: (rows as any[]).map((m) => ({ ...m, ...mediaRowToEditor(m), tags: m.tags })),
  };
}

export async function getMediaByIds(ids: string[]) {
  if (!ids.length) return [];
  const rows = await sql`select m.*, p.bucket as poster_bucket, p.path as poster_path from media m left join media p on p.id = m.poster_media_id where m.id = any(${ids}::uuid[])`;
  return rows.map(mediaRowToEditor);
}

export function buildKey(folder: string, filename: string) {
  const clean = filename.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '');
  const stamp = Date.now().toString(36);
  return `${folder.replace(/^\/+|\/+$/g, '')}/${stamp}-${clean}`;
}

export async function createUploadTarget(bucket: Bucket, folder: string, filename: string, contentType: string) {
  const key = buildKey(folder, filename);
  const target = await storage().getUploadUrl(bucket, key, contentType);
  return { key, ...target };
}

export interface NewMedia {
  kind: 'image' | 'video';
  bucket: Bucket;
  path: string;
  mime: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  durationSec?: number | null;
  aspectRatio?: string | null;
  posterMediaId?: string | null;
  altText?: string | null;
  tags?: string[];
  originalName?: string;
}

export async function registerMedia(m: NewMedia, actor: Actor) {
  const [row] = await sql`insert into media ${sql({
    kind: m.kind, bucket: m.bucket, path: m.path, mime: m.mime, sizeBytes: m.sizeBytes, width: m.width ?? null, height: m.height ?? null,
    durationSec: m.durationSec ?? null, aspectRatio: m.aspectRatio ?? null, posterMediaId: m.posterMediaId ?? null,
    altText: m.altText ?? null, tags: m.tags ?? [], originalName: m.originalName ?? null, createdBy: actor.id,
  } as any)} returning *`;
  await audit(sql, actor, 'upload', 'media', row.id as string, null, { path: m.path });
  return mediaRowToEditor(row);
}

export async function updateMediaMeta(id: string, values: { altText?: string | null; tags?: string[]; posterMediaId?: string | null }, actor: Actor) {
  await sql`update media set ${sql({ ...values, updatedBy: actor.id } as any)} where id = ${id}`;
  await audit(sql, actor, 'update', 'media', id, null, values);
}

/** Replace the file but keep the same media id, so every product / banner using it updates. */
export async function replaceMediaFile(id: string, m: Pick<NewMedia, 'path' | 'mime' | 'sizeBytes' | 'width' | 'height' | 'durationSec' | 'aspectRatio' | 'originalName'>, actor: Actor) {
  const [before] = await sql`select * from media where id = ${id}`;
  if (!before) throw new Error('Media not found');
  await sql`update media set ${sql({
    path: m.path, mime: m.mime, sizeBytes: m.sizeBytes, width: m.width ?? null, height: m.height ?? null,
    durationSec: m.durationSec ?? null, aspectRatio: m.aspectRatio ?? null, originalName: m.originalName ?? null,
    needsPhoto: false, updatedBy: actor.id,
  } as any)} where id = ${id}`;
  await audit(sql, actor, 'replace', 'media', id, { path: before.path }, { path: m.path });
  try {
    await storage().delete(before.bucket, before.path);
  } catch {
    /* old object may already be gone */
  }
}

export async function deleteMedia(id: string, actor: Actor) {
  const [m] = await sql.unsafe(`select m.*, ${USAGE} from media m where m.id = $1`, [id]);
  if (!m) return;
  const uses = m.productUses + m.contentUses + m.placementUses + m.notificationUses;
  if (uses > 0) throw new Error(`This file is in use (${uses} places). Remove it from those first, or use “Replace file”.`);
  await sql`delete from media where id = ${id}`;
  await audit(sql, actor, 'delete', 'media', id, { path: m.path }, null);
  try {
    await storage().delete(m.bucket, m.path);
  } catch {
    /* ignore */
  }
}

// ---------- import an image from a link (media picker "paste URL" and Excel import) ----------

/** Google Drive / Dropbox share links → direct download links. */
export function directImageUrl(raw: string) {
  const u = new URL(raw.trim());
  const drive = /\/file\/d\/([^/]+)/.exec(u.pathname) ?? (u.searchParams.get('id') ? [null, u.searchParams.get('id')] : null);
  if (/(^|\.)drive\.google\.com$/.test(u.hostname) && drive?.[1]) return `https://drive.google.com/uc?export=download&id=${drive[1]}`;
  if (/(^|\.)dropbox\.com$/.test(u.hostname)) {
    u.searchParams.set('dl', '1');
    return u.toString();
  }
  return u.toString();
}

function sniffImage(b: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

/** Reads width/height from PNG, JPEG or WebP headers (no image library needed). */
export function imageSize(b: Uint8Array, type: string): { width: number; height: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    if (type === 'image/png') return { width: dv.getUint32(16), height: dv.getUint32(20) };
    if (type === 'image/webp') {
      const chunk = String.fromCharCode(...b.slice(12, 16));
      if (chunk === 'VP8X') return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
      if (chunk === 'VP8 ') return { width: dv.getUint16(26, true) & 0x3fff, height: dv.getUint16(28, true) & 0x3fff };
      if (chunk === 'VP8L') {
        const bits = dv.getUint32(21, true);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
      }
    }
    if (type === 'image/jpeg') {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) return null;
        const marker = b[i + 1];
        const len = dv.getUint16(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: dv.getUint16(i + 5), width: dv.getUint16(i + 7) };
        i += 2 + len;
      }
    }
  } catch {
    /* corrupt header */
  }
  return null;
}

const PRIVATE_HOST = /^(localhost|0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|\[?f[cd]|\[?fe80)/i;

/** Downloads an https image into our storage (we never store third-party URLs) and registers it in the library. */
export async function importImageFromUrl(rawUrl: string, opts: { bucket: Bucket; folder: string; altText?: string | null }, actor: Actor) {
  const url = new URL(directImageUrl(rawUrl));
  if (url.protocol !== 'https:') throw new Error('Only https:// links are allowed.');
  if (PRIVATE_HOST.test(url.hostname) || url.hostname.endsWith('.internal') || url.hostname.endsWith('.local')) throw new Error('That address is not allowed.');
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'SaintRomanAdmin/1.0 (image import)' } });
  if (!res.ok) throw new Error(`Could not download (HTTP ${res.status}).`);
  const len = Number(res.headers.get('content-length') ?? 0);
  if (len > 10 * 1024 * 1024) throw new Error('Image is larger than 10 MB.');
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > 10 * 1024 * 1024) throw new Error('Image is larger than 10 MB.');
  const type = sniffImage(buf);
  if (!type) throw new Error((res.headers.get('content-type') ?? '').includes('html') ? 'The link opens a web page, not an image (for Google Drive, share as “Anyone with the link”).' : 'The link is not a JPG, PNG or WebP image.');
  const size = imageSize(buf, type);
  const ext = type.split('/')[1].replace('jpeg', 'jpg');
  const base = (url.pathname.split('/').pop() ?? '').replace(/\.[a-z0-9]+$/i, '') || 'image';
  const key = buildKey(opts.folder, `${base.slice(0, 60)}.${ext}`);
  await storage().putObject(opts.bucket, key, buf, type);
  return registerMedia({
    kind: 'image', bucket: opts.bucket, path: key, mime: type, sizeBytes: buf.length, width: size?.width ?? null, height: size?.height ?? null,
    aspectRatio: null, originalName: decodeURIComponent(url.pathname.split('/').pop() ?? 'image').slice(0, 200), altText: opts.altText ?? null,
  }, actor);
}
