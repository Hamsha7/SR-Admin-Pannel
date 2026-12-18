import Link from 'next/link';
import { requireAdmin } from '@/server/auth';
import { listNotifications } from '@/server/repo/notifications';
import { sql } from '@/server/db';
import { Badge, LinkButton, PageHeader, Pagination, Table, Td, Th } from '@/components/ui';
import { ConfirmAction } from '@/components/client';
import { can } from '@/shared/permissions';
import { dateTime, qs } from '@/lib/format';
import { cancelNotificationAction, sendNowAction } from './actions';

export const metadata = { title: 'Notifications' };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const page = Number(sp.page ?? 1);
  const [{ rows, total }, [tokens]] = await Promise.all([listNotifications({ status: sp.status, page }), sql`select count(*)::int as n from push_tokens where is_active`]);
  const canSend = can(admin.role, 'notifications.send');
  const tone: Record<string, any> = { sent: 'success', scheduled: 'gold', draft: 'neutral', failed: 'danger', cancelled: 'neutral' };
  return (
    <>
      <PageHeader title="Notifications" subtitle={`Sent notifications appear in the app’s inbox; with push on they also go to ${tokens.n} registered device(s). Drafts from the product “Send notification” toggle show up here.`} actions={canSend && <LinkButton variant="primary" href="/notifications/new">Compose</LinkButton>} />
      <div className="mb-4 flex gap-1 text-sm">
        {['', 'draft', 'scheduled', 'sent', 'failed'].map((s) => <Link key={s} href={`/notifications${qs({}, { status: s })}`} className={`rounded-full px-3 py-1 ${sp.status === s || (!sp.status && !s) ? 'bg-obsidian text-white' : 'border border-line bg-white'}`}>{s || 'All'}</Link>)}
      </div>
      <Table>
        <thead><tr><Th>Notification</Th><Th>Category</Th><Th>Audience</Th><Th>Push</Th><Th>When</Th><Th>Status</Th><Th></Th></tr></thead>
        <tbody>
          {rows.map((n: any) => (
            <tr key={n.id}>
              <Td><p className="font-medium">{n.title}</p><p className="max-w-md text-xs text-ink-3">{n.body}</p>{n.productTitle && <p className="text-xs text-gold">Product: {n.productTitle}{n.sendOnPublish && n.status === 'draft' ? ' · sends when it goes live' : ''}</p>}</Td>
              <Td><Badge>{n.category}</Badge></Td>
              <Td className="text-xs">{n.audience}</Td>
              <Td className="text-xs">{n.sendPush ? (n.status === 'sent' ? `${n.sentCount} sent` : 'yes') : 'inbox only'}</Td>
              <Td className="text-xs">{n.sentAt ? dateTime(n.sentAt) : n.scheduledAt ? `at ${dateTime(n.scheduledAt)}` : '—'}</Td>
              <Td><Badge tone={tone[n.status]}>{n.status}</Badge>{n.error && <p className="text-xs text-danger">{n.error}</p>}</Td>
              <Td className="whitespace-nowrap text-right">
                {canSend && ['draft', 'scheduled'].includes(n.status) && (
                  <>
                    <LinkButton size="sm" variant="ghost" href={`/notifications/new?id=${n.id}`}>Edit</LinkButton>
                    <ConfirmAction variant="primary" label="Send now" confirmText={`Send “${n.title}” to ${n.audience === 'all' ? 'all shoppers' : `${n.audience} shoppers`} now? This can’t be undone.`} action={sendNowAction.bind(null, n.id)} />
                    <ConfirmAction label="Cancel" confirmText="Cancel this notification?" action={cancelNotificationAction.bind(null, n.id)} />
                  </>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Pagination page={page} total={total} perPage={50} href={(p) => `/notifications${qs(sp, { page: p })}`} />
    </>
  );
}
