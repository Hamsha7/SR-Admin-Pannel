import { requireAdmin } from '@/server/auth';
import { editorContext } from '@/server/repo/products';
import { PageHeader } from '@/components/ui';
import { ProductEditor } from '../editor';
import { can } from '@/shared/permissions';

export const metadata = { title: 'Add product' };

export default async function NewProductPage() {
  const admin = await requireAdmin('catalog.price');
  const ctx = await editorContext();
  return (
    <>
      <PageHeader title="Add product" crumbs={[{ href: '/products', label: 'Products' }, { label: 'Add' }]} subtitle="Drafts never affect the app. Publishing needs every required item on the checklist." />
      <ProductEditor ctx={JSON.parse(JSON.stringify(ctx))} initial={null} initialMedia={{}} meta={null} canPrice={can(admin.role, 'catalog.price')} />
    </>
  );
}
