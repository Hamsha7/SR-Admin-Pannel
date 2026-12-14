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
