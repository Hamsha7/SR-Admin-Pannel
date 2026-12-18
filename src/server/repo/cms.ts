import { sql } from '../db';
import { audit, type Actor } from '../audit';
import { urlFor } from '../media-url';
import type { PageSectionInput } from '@/shared/schemas';

export async function listSections(page: string) {
  const rows = await sql`
    select s.*, m.bucket as m_bucket, m.path as m_path, m.needs_photo as m_needs_photo, v.bucket as v_bucket, v.path as v_path
    from page_sections s left join media m on m.id = s.media_id left join media v on v.id = s.video_media_id
    where s.page = ${page} order by s.sort_order, s.created_at`;
  return rows.map((s: any) => ({
    ...s,
    imageUrl: s.mPath ? urlFor(s.mBucket, s.mPath, 'card') : null,
    imageNeedsReplacement: !!s.mNeedsPhoto,
    videoUrl: s.vPath ? urlFor(s.vBucket, s.vPath) : null,
    isLiveNow: s.isActive && (!s.startsAt || new Date(s.startsAt) <= new Date()) && (!s.endsAt || new Date(s.endsAt) > new Date()),
  }));
}

export async function saveSection(input: PageSectionInput, actor: Actor) {
  const values = {
    page: input.page,
    sectionType: input.sectionType,
    title: input.title,
    subtitle: input.subtitle,
    ctaLabel: input.ctaLabel,
    mediaId: input.mediaId,
    videoMediaId: input.videoMediaId,
    target: input.target ? sql.json(input.target as any) : null,
    productQuery: input.productQuery ? sql.json(input.productQuery as any) : null,
    productIds: input.productIds,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    isActive: input.isActive,
    updatedBy: actor.id,
  };
  if (input.id) {
    const [before] = await sql`select * from page_sections where id = ${input.id}`;
    await sql`update page_sections set ${sql(values as any)}, extra = coalesce(extra, '{}'::jsonb) || ${sql.json({ textInImage: input.textInImage })} where id = ${input.id}`;
    await audit(sql, actor, 'update', 'page_sections', input.id, before, values);
    return input.id;
  }
  const [{ max }] = await sql`select coalesce(max(sort_order), -1)::int as max from page_sections where page = ${input.page}`;
  const [r] = await sql`insert into page_sections ${sql({ ...values, extra: sql.json({ textInImage: input.textInImage }), sortOrder: max + 1, createdBy: actor.id } as any)} returning id`;
  await audit(sql, actor, 'create', 'page_sections', r.id as string, null, values);
  return r.id as string;
}

export async function reorderSections(page: string, orderedIds: string[], actor: Actor) {
  await sql.begin(async (tx) => {
    for (const [i, id] of orderedIds.entries()) await tx`update page_sections set sort_order = ${i} where id = ${id} and page = ${page}`;
  });
  await audit(sql, actor, 'reorder', 'page_sections', page, null, orderedIds);
}

export async function toggleSection(id: string, isActive: boolean, actor: Actor) {
  await sql`update page_sections set is_active = ${isActive}, updated_by = ${actor.id} where id = ${id}`;
  await audit(sql, actor, isActive ? 'activate' : 'deactivate', 'page_sections', id);
}

export async function deleteSection(id: string, actor: Actor) {
  const [before] = await sql`delete from page_sections where id = ${id} returning *`;
  await audit(sql, actor, 'delete', 'page_sections', id, before, null);
}

export async function listVideoPlacements() {
  const rows = await sql`
    select vp.*, m.bucket, m.path, m.duration_sec, p.title as product_title, p.style_code
    from video_placements vp join media m on m.id = vp.video_media_id left join products p on p.id = vp.product_id
    where vp.placement <> 'product_page'
    order by vp.placement, vp.sort_order, vp.created_at desc`;
  return rows.map((r: any) => ({ ...r, url: urlFor(r.bucket, r.path) }));
}

export async function savePlacement(
  v: { id?: string; videoMediaId: string; placement: string; title?: string | null; startsAt?: string | null; endsAt?: string | null; isActive: boolean },
  actor: Actor,
) {
  const values = { videoMediaId: v.videoMediaId, placement: v.placement, title: v.title ?? null, startsAt: v.startsAt ?? null, endsAt: v.endsAt ?? null, isActive: v.isActive, updatedBy: actor.id };
  if (v.id) {
    await sql`update video_placements set ${sql(values as any)} where id = ${v.id}`;
    await audit(sql, actor, 'update', 'video_placements', v.id, null, values);
    return v.id;
  }
  const [r] = await sql`insert into video_placements ${sql({ ...values, createdBy: actor.id } as any)} returning id`;
  await audit(sql, actor, 'create', 'video_placements', r.id as string, null, values);
  return r.id as string;
}

export async function deletePlacement(id: string, actor: Actor) {
  await sql`delete from video_placements where id = ${id}`;
  await audit(sql, actor, 'delete', 'video_placements', id);
}
