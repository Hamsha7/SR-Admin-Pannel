import { sql } from './db';
import { sendNotification } from './repo/notifications';

/**
 * Background jobs as plain functions (portable to Lambda + EventBridge). Run every minute via /v1/jobs/tick.
 * - scheduled products go live; products past unpublish_at go back to draft
 * - scheduled notifications (and "send at publish time" product notifications) are sent
 * - catalog_version is bumped when date windows of sections / placements / coupons open or close
 */
export async function runScheduledJobs() {
  const published = await sql`
    update products set status = 'published', version = version + 1
    where status = 'scheduled' and publish_at <= now() and archived_at is null
    returning id`;
  const unpublished = await sql`
    update products set status = 'draft', version = version + 1
    where status in ('published','scheduled') and unpublish_at is not null and unpublish_at <= now()
    returning id`;

  // product "send notification at publish time" drafts whose product is now live
  const onPublish = await sql`
    select n.id from notifications n join live_products p on p.id = n.product_id
    where n.send_on_publish and n.status = 'draft' and n.sent_at is null`;
  const due = await sql`select id from notifications where status = 'scheduled' and scheduled_at <= now() and sent_at is null`;
  const results: { id: string; ok: boolean; error?: string }[] = [];
  for (const n of [...onPublish, ...due]) {
    try {
      await sendNotification(n.id as string, null);
      results.push({ id: n.id as string, ok: true });
    } catch (e) {
      results.push({ id: n.id as string, ok: false, error: (e as Error).message });
    }
  }

  // Date windows crossing since the last tick -> bump version so apps refetch.
  const [meta] = await sql`select updated_at from app_meta where key = 'last_tick'`;
  const lastTick: Date = meta?.updatedAt ?? new Date(Date.now() - 60_000);
  const [{ crossed }] = await sql`
    select (
      exists (select 1 from page_sections where (starts_at > ${lastTick} and starts_at <= now()) or (ends_at > ${lastTick} and ends_at <= now()))
      or exists (select 1 from video_placements where (starts_at > ${lastTick} and starts_at <= now()) or (ends_at > ${lastTick} and ends_at <= now()))
      or exists (select 1 from coupons where (starts_at > ${lastTick} and starts_at <= now()) or (ends_at > ${lastTick} and ends_at <= now()))
    ) as crossed`;
  if (crossed) await sql`update app_meta set value = value + 1, updated_at = now() where key = 'catalog_version'`;
  await sql`insert into app_meta (key, value, updated_at) values ('last_tick', 0, now())
            on conflict (key) do update set updated_at = now()`;

  return { published: published.length, unpublished: unpublished.length, notifications: results, windowsChanged: crossed };
}
