import { requireAdmin } from '@/server/auth';
import { listMedia } from '@/server/repo/media';
import { FilterBar, Input, PageHeader, Pagination, Select } from '@/components/ui';
import { qs } from '@/lib/format';
import { can } from '@/shared/permissions';
import { MediaGrid, MediaUpload } from './grid';

export const metadata = { title: 'Media library' };

export default async function MediaPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; bucket?: string; needs?: string; page?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const page = Number(sp.page ?? 1);
  const data = await listMedia({ q: sp.q, kind: sp.kind, bucket: sp.bucket, page, needsPhoto: sp.needs === '1' ? true : undefined });
  const canWrite = can(admin.role, 'media.write');
  return (
    <>
      <PageHeader title="Media library" subtitle="Every image and video, with where it’s used. Replacing a file keeps it in every product and banner that uses it." />
      {canWrite && <MediaUpload />}
      <FilterBar>
        <Input name="q" defaultValue={sp.q} placeholder="File name, tag or alt text" className="w-64" aria-label="Search" />
        <Select name="kind" defaultValue={sp.kind ?? ''} className="w-32" aria-label="Type"><option value="">All types</option><option value="image">Images</option><option value="video">Videos</option></Select>
        <Select name="bucket" defaultValue={sp.bucket ?? ''} className="w-40" aria-label="Bucket"><option value="">All folders</option><option value="product-images">Product images</option><option value="product-videos">Product videos</option><option value="cms-media">App content</option></Select>
        <Select name="needs" defaultValue={sp.needs ?? ''} className="w-44" aria-label="Needs photo"><option value="">Any</option><option value="1">Needs photo (placeholder)</option></Select>
      </FilterBar>
      <MediaGrid rows={JSON.parse(JSON.stringify(data.rows))} canWrite={canWrite} />
      <Pagination page={page} total={data.total} perPage={48} href={(p) => `/media${qs(sp, { page: p })}`} />
    </>
  );
}
