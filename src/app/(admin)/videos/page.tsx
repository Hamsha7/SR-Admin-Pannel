import { requireAdmin } from '@/server/auth';
import { listVideoPlacements } from '@/server/repo/cms';
import { getMediaByIds } from '@/server/repo/media';
import { Badge, Card, Empty, PageHeader } from '@/components/ui';
import { VIDEO_PLACEMENT_LABELS } from '@/shared/constants';
import { can } from '@/shared/permissions';
import { dateTime } from '@/lib/format';
import { PlacementButtons } from './placement-buttons';

export const metadata = { title: 'Video placements' };

export default async function VideosPage() {
  const admin = await requireAdmin();
  const rows = await listVideoPlacements();
  const media = await getMediaByIds(rows.map((r: any) => r.videoMediaId));
  const canWrite = can(admin.role, 'cms.write');
  const groups = ['home_featured', 'new_in', 'seasonal_offer'] as const;
  return (
    <>
      <PageHeader title="Video placements" subtitle="Videos shown in the Home Featured slot, the New In reel and the Seasonal Offer slot. Product videos with these boxes ticked in the product editor appear here too." actions={canWrite && <PlacementButtons mode="add" media={{}} />} />
      <div className="grid gap-6 lg:grid-cols-3">
        {groups.map((g) => {
          const list = rows.filter((r: any) => r.placement === g);
          return (
            <Card key={g} title={VIDEO_PLACEMENT_LABELS[g]}>
              {list.length === 0 ? <Empty title="No videos yet" /> : (
                <ul className="flex flex-col gap-3">
                  {list.map((r: any) => (
                    <li key={r.id} className="flex gap-3">
                      <video src={r.url} muted className="h-28 w-16 rounded bg-obsidian object-cover" />
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-medium">{r.title ?? 'Untitled'}</p>
                        {r.productTitle && <p className="text-xs text-ink-3">From product {r.styleCode}</p>}
                        <p className="text-xs text-ink-3">{r.startsAt ? dateTime(r.startsAt) : 'now'} – {r.endsAt ? dateTime(r.endsAt) : 'no end'}</p>
                        {!r.isActive && <Badge tone="danger">inactive</Badge>}
                        {canWrite && !r.productId && <PlacementButtons mode="edit" row={JSON.parse(JSON.stringify(r))} media={Object.fromEntries(media.map((m) => [m.mediaId, m]))} />}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
