import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/server/auth';
import { listSections } from '@/server/repo/cms';
import { getMediaByIds } from '@/server/repo/media';
import { sql } from '@/server/db';
import { PageHeader, LinkButton, cx } from '@/components/ui';
import { PAGES, PAGE_LABELS, type PageKey } from '@/shared/constants';
import { can } from '@/shared/permissions';
import { SectionsEditor } from './sections-editor';

export default async function ContentPage({ params }: { params: Promise<{ page: string }> }) {
  const admin = await requireAdmin();
  const { page } = await params;
  if (!(PAGES as readonly string[]).includes(page)) notFound();
  const sections = await listSections(page);
  const mediaIds = sections.flatMap((s: any) => [s.mediaId, s.videoMediaId]).filter(Boolean);
  const [media, productSlugs, categories] = await Promise.all([
    getMediaByIds(mediaIds),
    sql`select id, slug from products where id = any(${sections.flatMap((s: any) => s.productIds ?? [])}::uuid[])`,
    sql`select key, app_category_key, label from categories where archived_at is null order by sort_order`,
  ]);
  return (
    <>
      <PageHeader
        title={`App content · ${PAGE_LABELS[page as PageKey]}`}
        subtitle="Sections appear in the app in this order. Changes go live within seconds; scheduled sections show only between their dates."
        actions={<LinkButton href={`/v1/pages/${page}`} target="_blank" prefetch={false} size="sm">View API JSON</LinkButton>}
      />
      <nav className="mb-5 flex flex-wrap gap-1" aria-label="App screens">
        {PAGES.map((p) => (
          <Link key={p} href={`/content/${p}`} className={cx('rounded-full px-3 py-1.5 text-sm', p === page ? 'bg-obsidian text-white' : 'bg-white text-ink-2 border border-line hover:border-gold')}>{PAGE_LABELS[p]}</Link>
        ))}
      </nav>
      <SectionsEditor
        page={page}
        sections={JSON.parse(JSON.stringify(sections))}
        media={Object.fromEntries(media.map((m) => [m.mediaId, m]))}
        slugs={Object.fromEntries(productSlugs.map((r: any) => [r.id, r.slug]))}
        categories={JSON.parse(JSON.stringify(categories))}
        canWrite={can(admin.role, 'cms.write')}
      />
    </>
  );
}
