import { requireAdmin } from '@/server/auth';
import { getNotification } from '@/server/repo/notifications';
import { getMediaByIds } from '@/server/repo/media';
import { PageHeader } from '@/components/ui';
import { toLocalInput } from '@/lib/format';
import { Composer } from './composer';

export const metadata = { title: 'Compose notification' };

export default async function NewNotificationPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  await requireAdmin('notifications.send');
  const { id } = await searchParams;
  const n: any = id ? await getNotification(id) : null;
  const media = n?.imageMediaId ? await getMediaByIds([n.imageMediaId]) : [];
  const t = n?.target ?? {};
  const initial = n
    ? { category: n.category, tag: n.tag, tagTone: n.tagTone, title: n.title, body: n.body, imageMediaId: n.imageMediaId, audience: n.audience, sendPush: n.sendPush,
        scheduledAt: toLocalInput(n.scheduledAt), targetType: t.type ?? '', targetValue: t.productId ?? t.category ?? t.screen ?? '' }
    : { category: 'OFFERS', tag: 'OFFER', tagTone: 'sand', title: '', body: '', audience: 'all', sendPush: true, targetType: '', targetValue: '', scheduledAt: '' };
  return (
    <>
      <PageHeader title={n ? 'Edit notification' : 'Compose notification'} crumbs={[{ href: '/notifications', label: 'Notifications' }, { label: n ? 'Edit' : 'New' }]} />
      <Composer id={n?.id ?? null} initial={initial} media={Object.fromEntries(media.map((m) => [m.mediaId, m]))} />
    </>
  );
}
