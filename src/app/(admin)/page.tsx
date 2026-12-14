import { requireAdmin } from '@/server/auth';
import { dashboardStats } from '@/server/repo/ops';
import { Card, LinkButton, PageHeader, Stat, Badge } from '@/components/ui';
import { dateTime } from '@/lib/format';
import { can } from '@/shared/permissions';

export const metadata = { title: 'Dashboard' };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const admin = await requireAdmin();
  const { denied } = await searchParams;
  const { stats: s, upcoming, recent } = await dashboardStats();
  return (
    <>
      <PageHeader
        title={`Good day, ${admin.name.split(' ')[0]}`}
        subtitle={`App catalog version ${s.catalogVersion} · every publish bumps this so the app refreshes.`}
        actions={
          <>
            {can(admin.role, 'catalog.price') && <LinkButton variant="primary" href="/products/new">Add product</LinkButton>}
            {can(admin.role, 'media.write') && <LinkButton href="/media">Upload media</LinkButton>}
            {can(admin.role, 'notifications.send') && <LinkButton href="/notifications/new">Send notification</LinkButton>}
          </>
        }
      />
      {denied && <p className="mb-4 rounded-lg bg-warn-bg px-4 py-3 text-sm text-warn">Your role doesn’t have access to that page.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Live products" value={s.liveProducts} href="/products?status=published&flag=active" />
        <Stat label="Drafts" value={s.drafts} href="/products?status=draft" />
        <Stat label="Out-of-stock variants" value={s.outOfStock} href="/inventory?state=out" tone={s.outOfStock ? 'danger' : undefined} />
        <Stat label="Low-stock variants" value={s.lowStock} href="/inventory?state=low" tone={s.lowStock ? 'warn' : undefined} />
        <Stat label="Products missing photos" value={s.missingMedia} href="/products?missing=media" tone={s.missingMedia ? 'warn' : undefined} />
        <Stat label="Going live in 7 days" value={s.scheduled7d} href="/products?status=scheduled" tone="gold" />
        <Stat label="Pending reviews" value={s.pendingReviews} href="/reviews?status=pending" />
        <Stat label="Open return requests" value={s.openReturns} href="/returns?status=requested" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Scheduled next">
          {upcoming.length === 0 ? <p className="text-sm text-ink-3">Nothing scheduled.</p> : (
            <ul className="divide-y divide-line">
              {upcoming.map((u: any) => (
                <li key={u.kind + u.id} className="flex items-center justify-between py-2 text-sm">
                  <span><Badge tone="gold">{u.kind}</Badge> <span className="ml-2">{u.label}</span></span>
                  <span className="text-ink-3">{dateTime(u.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Recent changes" actions={can(admin.role, 'audit.read') ? <LinkButton size="sm" variant="ghost" href="/settings/audit">Audit log</LinkButton> : null}>
          <ul className="divide-y divide-line">
            {recent.map((a: any) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate"><span className="font-medium">{a.actorEmail}</span> · {a.action} · {a.entity}</span>
                <span className="shrink-0 text-ink-3">{dateTime(a.at)}</span>
              </li>
            ))}
            {recent.length === 0 && <li className="text-sm text-ink-3">No changes yet.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
