import { notFound } from 'next/navigation';
import { requireAdmin } from '@/server/auth';
import { editorContext, getProductForEdit } from '@/server/repo/products';
import { LinkButton, PageHeader } from '@/components/ui';
import { ConfirmAction } from '@/components/client';
import { ProductEditor } from '../editor';
import { can } from '@/shared/permissions';
import { bulkAction, deleteProductsAction } from '../actions';

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [ctx, data] = await Promise.all([editorContext(), getProductForEdit(id)]);
  if (!data) notFound();
  const archive = async () => {
    'use server';
    const r = await bulkAction([id], 'archive');
    return r.error ? { error: r.error } : {};
  };
  const duplicate = async () => {
    'use server';
    const r = await bulkAction([id], 'duplicate');
    return r.error ? { error: r.error } : {};
  };
  const remove = async () => {
    'use server';
    const r = await deleteProductsAction([id]);
    return r.error ? { error: r.error } : {};
  };
  const restore = async () => {
    'use server';
    const r = await bulkAction([id], 'unpublish');
    return r.error ? { error: r.error } : {};
  };
  return (
    <>
      <PageHeader
        title={data.input.title}
        subtitle={`${data.input.styleCode} · app id “${data.input.slug}”`}
        crumbs={[{ href: '/products', label: 'Products' }, { label: data.input.styleCode }]}
        actions={
          <>
            {data.meta.isLive && <LinkButton size="sm" href={`/v1/products/${data.input.slug}`} target="_blank" prefetch={false}>View API JSON</LinkButton>}
            {can(admin.role, 'catalog.price') && <ConfirmAction label="Duplicate" variant="secondary" confirmText="Create a draft copy of this product (with stock set to 0)?" action={duplicate} done="/products?sort=updated" />}
            {can(admin.role, 'catalog.write') && data.input.status !== 'archived' && <ConfirmAction label="Archive" variant="secondary" confirmText="Archive this product? It disappears from the app immediately, but you can restore it later." action={archive} done="/products" />}
            {can(admin.role, 'catalog.write') && data.input.status === 'archived' && <ConfirmAction label="Restore as draft" variant="secondary" confirmText="Move this product back to Draft so you can edit and publish it again?" action={restore} />}
            {can(admin.role, 'catalog.price') && <ConfirmAction label="Delete" confirmText={`Permanently delete “${data.input.title}”? It disappears from the app with its colours, sizes, stock and reviews. Photos stay in the Media library. This can’t be undone.`} action={remove} done="/products" />}
          </>
        }
      />
      <ProductEditor
        ctx={JSON.parse(JSON.stringify(ctx))}
        initial={JSON.parse(JSON.stringify(data.input))}
        initialMedia={data.mediaInfo}
        meta={JSON.parse(JSON.stringify(data.meta))}
        canPrice={can(admin.role, 'catalog.price')}
      />
    </>
  );
}
