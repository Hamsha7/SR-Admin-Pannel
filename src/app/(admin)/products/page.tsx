import { requireAdmin } from '@/server/auth';
import { listProducts } from '@/server/repo/products';
import { sql } from '@/server/db';
import { FilterBar, Input, LinkButton, PageHeader, Pagination, Select } from '@/components/ui';
import { qs } from '@/lib/format';
import { can } from '@/shared/permissions';
import { ProductTable } from './product-table';

export const metadata = { title: 'Products' };

type SP = { q?: string; department?: string; category?: string; flag?: string; status?: string; stock?: string; sort?: string; page?: string; missing?: string };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const page = Number(sp.page ?? 1);
  const [{ rows, total, perPage }, cats] = await Promise.all([
    listProducts({ ...sp, page, stock: sp.stock as any, missing: sp.missing as any }),
    sql`select key, label from categories where archived_at is null order by sort_order`,
  ]);
  const base = { ...sp } as Record<string, string | undefined>;
  return (
    <>
      <PageHeader
        title="Products"
        subtitle="Only Live products appear in the app. Drafts never affect the app."
        actions={
          <>
            <LinkButton href={`/products/export${qs(base, { page: undefined })}`} prefetch={false}>Export CSV</LinkButton>
            {can(admin.role, 'catalog.price') && <LinkButton href="/products/import">Import from Excel</LinkButton>}
            {can(admin.role, 'catalog.price') && <LinkButton variant="primary" href="/products/new">Add product</LinkButton>}
          </>
        }
      />
      <FilterBar>
        <Input name="q" defaultValue={sp.q} placeholder="Name, style code, SKU" className="w-56" aria-label="Search" />
        <Select name="department" defaultValue={sp.department ?? ''} className="w-36" aria-label="Department">
          <option value="">All departments</option><option value="women">Women</option><option value="men">Men</option><option value="kids">Kids</option>
        </Select>
        <Select name="category" defaultValue={sp.category ?? ''} className="w-48" aria-label="Category">
          <option value="">All categories</option>
          {cats.map((c: any) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </Select>
        <Select name="status" defaultValue={sp.status ?? ''} className="w-36" aria-label="Status">
          <option value="">Any status</option><option value="published">Published</option><option value="scheduled">Scheduled</option><option value="draft">Draft</option><option value="archived">Archived</option>
        </Select>
        <Select name="flag" defaultValue={sp.flag ?? ''} className="w-36" aria-label="Flag">
          <option value="">Any flag</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="new">New In</option><option value="featured">Featured</option><option value="bestseller">Best Seller</option><option value="offer">Offer</option>
        </Select>
        <Select name="stock" defaultValue={sp.stock ?? ''} className="w-36" aria-label="Stock">
          <option value="">Any stock</option><option value="out">Has sold-out sizes</option><option value="low">Has low stock</option><option value="in">All in stock</option>
        </Select>
        <Select name="missing" defaultValue={sp.missing ?? ''} className="w-40" aria-label="Media">
          <option value="">Any media</option><option value="media">Missing photos</option>
        </Select>
        <Select name="sort" defaultValue={sp.sort ?? 'updated'} className="w-40" aria-label="Sort">
          <option value="updated">Last updated</option><option value="name">Name A–Z</option><option value="style">Style code</option><option value="price">Price ↑</option><option value="-price">Price ↓</option><option value="stock">Stock ↑</option>
        </Select>
      </FilterBar>
      <ProductTable rows={JSON.parse(JSON.stringify(rows))} canPrice={can(admin.role, 'catalog.price')} canWrite={can(admin.role, 'catalog.write')} />
      <Pagination page={page} total={total} perPage={perPage} href={(p) => `/products${qs(base, { page: p })}`} />
    </>
  );
}
