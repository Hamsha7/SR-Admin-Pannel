import { requireAdmin } from '@/server/auth';
import { taxonomyOverview } from '@/server/repo/taxonomy';
import { getMediaByIds } from '@/server/repo/media';
import { PageHeader } from '@/components/ui';
import { can } from '@/shared/permissions';
import { TaxonomyEditor } from './taxonomy-editor';

export const metadata = { title: 'Categories & attributes' };

export default async function CategoriesPage() {
  const admin = await requireAdmin();
  const data = await taxonomyOverview();
  const banners = await getMediaByIds(data.categories.map((c: any) => c.bannerMediaId).filter(Boolean));
  return (
    <>
      <PageHeader title="Categories & attributes" subtitle="Categories are data: add one, choose its size system, its fit attributes and its default return rule. Order here sets the order of tiles in the app." />
      <TaxonomyEditor data={JSON.parse(JSON.stringify(data))} banners={Object.fromEntries(banners.map((b) => [b.mediaId, b]))} canWrite={can(admin.role, 'catalog.write')} />
    </>
  );
}
