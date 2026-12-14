import { requireAdmin } from '@/server/auth';
import { listReviews } from '@/server/repo/ops';
import { Badge, Card, Empty, FilterBar, Input, PageHeader, Pagination, Select } from '@/components/ui';
import { can } from '@/shared/permissions';
import { dateTime, qs } from '@/lib/format';
import { AddReviewButton, ReviewActions } from './review-actions';
import { sql } from '@/server/db';

export const metadata = { title: 'Reviews' };

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ status?: string; rating?: string; q?: string; page?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const page = Number(sp.page ?? 1);
  const { rows, total } = await listReviews({ status: sp.status, rating: sp.rating ? Number(sp.rating) : undefined, q: sp.q, page });
  const canMod = can(admin.role, 'reviews.moderate');
  const products = (await sql`select id, title, style_code from products where status <> 'archived' order by title`).map((p: any) => ({ value: p.id as string, label: `${p.title} (${p.styleCode})` }));
  return (
    <>
      <PageHeader title="Reviews" subtitle="Approved reviews show in the app (Client Impressions) and update the product’s rating and review count." actions={canMod && <AddReviewButton products={products} />} />
      <FilterBar>
        <Input name="q" defaultValue={sp.q} placeholder="Product, text or author" className="w-60" aria-label="Search" />
        <Select name="status" defaultValue={sp.status ?? ''} className="w-36" aria-label="Status"><option value="">Any status</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></Select>
        <Select name="rating" defaultValue={sp.rating ?? ''} className="w-32" aria-label="Rating"><option value="">Any rating</option>{[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} ★</option>)}</Select>
      </FilterBar>
      {rows.length === 0 && <Empty title="No reviews match" />}
      <div className="flex flex-col gap-3">
        {rows.map((r: any) => (
          <Card key={r.id}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <p className="text-xs text-ink-3">{r.productTitle} · {r.styleCode} · {dateTime(r.createdAt)}</p>
                <p className="mt-1"><span className="text-gold">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span> <b className="ml-2">{r.headline}</b></p>
                <p className="mt-1 text-sm text-ink-2">{r.text}</p>
                <p className="mt-2 text-xs text-ink-3">{r.authorName}{r.city ? `, ${r.city}` : ''} · size {r.size ?? '—'} · {r.shade ?? ''} {r.verified && <Badge tone="success">verified</Badge>}</p>
                {r.adminReply && <p className="mt-2 rounded-lg bg-ivory-warm p-2 text-sm"><b>Atelier reply:</b> {r.adminReply}</p>}
              </div>
              <div className="flex flex-col items-end gap-2">
                <Badge tone={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : 'gold'}>{r.status}</Badge>
                {canMod && <ReviewActions review={JSON.parse(JSON.stringify(r))} products={products} />}
              </div>
            </div>
          </Card>
        ))}
      </div>
      <Pagination page={page} total={total} perPage={30} href={(p) => `/reviews${qs(sp, { page: p })}`} />
    </>
  );
}
