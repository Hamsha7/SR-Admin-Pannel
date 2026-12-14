import { sql, type Q } from '../db';
import { audit, type Actor } from '../audit';
import { push } from '@/providers';
import type { NotificationInput } from '@/shared/schemas';

export async function listNotifications(opts: { status?: string; page?: number }) {
  const page = Math.max(1, opts.page ?? 1);
  const rows = await sql`
    select n.*, p.title as product_title, count(*) over() as total
    from notifications n left join products p on p.id = n.product_id
    where (${opts.status ?? null}::text is null or n.status = ${opts.status ?? null})
    order by coalesce(n.sent_at, n.scheduled_at, n.created_at) desc
    limit 50 offset ${(page - 1) * 50}`;
  return { rows, total: Number(rows[0]?.total ?? 0) };
}

export async function getNotification(id: string) {
  const [n] = await sql`select * from notifications where id = ${id}`;
  return n ?? null;
}

export async function saveNotification(input: NotificationInput, actor: Actor, mode: 'draft' | 'send' | 'schedule') {
  const status = mode === 'draft' ? 'draft' : mode === 'schedule' ? 'scheduled' : 'draft';
  const values = {
    category: input.category,
    tag: input.tag,
    tagTone: input.tagTone,
    title: input.title,
    body: input.body,
    imageMediaId: input.imageMediaId,
    target: input.target ? sql.json(input.target) : null,
    audience: input.audience,
    sendPush: input.sendPush,
    scheduledAt: mode === 'schedule' ? input.scheduledAt : null,
    status,
    updatedBy: actor.id,
  };
  let id = input.id;
  if (id) {
    const [before] = await sql`select * from notifications where id = ${id}`;
    if (before?.status === 'sent') throw new Error('This notification was already sent and cannot be edited.');
    await sql`update notifications set ${sql(values as any)} where id = ${id}`;
    await audit(sql, actor, 'update', 'notifications', id, before, values);
  } else {
    const [row] = await sql`insert into notifications ${sql({ ...values, createdBy: actor.id } as any)} returning id`;
    id = row.id as string;
    await audit(sql, actor, 'create', 'notifications', id, null, values);
  }
  if (mode === 'send') await sendNotification(id!, actor);
  return id!;
}

const SEND_LIMIT_PER_HOUR = Number(process.env.NOTIFICATION_SENDS_PER_HOUR ?? 20);

/** Marks a notification sent (it then shows in the app's inbox via /v1/notifications) and pushes it if asked. */
export async function sendNotification(id: string, actor: Actor | null, q: Q = sql) {
  const [{ count }] = await q`select count(*)::int as count from notifications where sent_at > now() - interval '1 hour'`;
  if (count >= SEND_LIMIT_PER_HOUR) throw new Error(`Rate limit: at most ${SEND_LIMIT_PER_HOUR} notifications per hour.`);

  // Claim the row: set sent_at first so two ticks can't send the same notification twice.
  const [n] = await q`update notifications set sent_at = now() where id = ${id} and status in ('draft','scheduled') and sent_at is null returning *`;
  if (!n) throw new Error('Notification not found or already sent.');

  let sentCount = 0;
  let error: string | null = null;
  if (n.sendPush) {
    const tokens = await q`
      select token from push_tokens
      where is_active and (${n.audience} = 'all' or department_pref is null or department_pref in (${n.audience}, 'all'))`;
    if (tokens.length) {
      try {
        const res = await push().send(
          tokens.map((t) => ({ to: t.token as string, title: n.title, body: n.body, data: { notificationId: n.id, target: n.target } })),
        );
        sentCount = res.sent;
        if (res.invalidTokens.length) await q`update push_tokens set is_active = false where token = any(${res.invalidTokens}::text[])`;
        if (res.failed && !res.sent) error = `${res.failed} pushes failed`;
      } catch (e) {
        error = (e as Error).message;
      }
    }
  }
  await q`update notifications set status = ${error ? 'failed' : 'sent'}, sent_at = now(), sent_count = ${sentCount}, error = ${error}
          where id = ${id}`;
  await audit(q, actor, 'send', 'notifications', id, null, { sentCount, error });
  return { sentCount, error };
}
