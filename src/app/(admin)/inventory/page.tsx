import Link from 'next/link';
import { requireAdmin } from '@/server/auth';
import { listVariants, stockHistory } from '@/server/repo/inventory';
import { Card, FilterBar, Input, LinkButton, PageHeader, Pagination, Select } from '@/components/ui';
import { dateTime, qs } from '@/lib/format';
import { can } from '@/shared/permissions';
import { InventoryGrid, CsvImport } from './grid';

export const metadata = { title: 'Inventory' };

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ q?: string; state?: string; page?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const page = Number(sp.page ?? 1);
  const [data, history] = await Promise.all([listVariants({ q: sp.q, state: sp.state as any, page }), stockHistory(15)]);
  const canWrite = can(admin.role, 'inventory.write');
  return (
    <>
      <PageHeader
        title="Inventory"
        subtitle="Stock per SKU (size × colour). Zero stock shows that size as sold out in the app; stock at or under the threshold shows “only N left”."
        actions={<><LinkButton href={`/inventory/export${qs(sp, { page: undefined })}`} prefetch={false}>Export CSV</LinkButton>{canWrite && <CsvImport />}</>}
      />
      <FilterBar>
        <Input name="q" defaultValue={sp.q} placeholder="SKU, product or style code" className="w-64" aria-label="Search" />
        <Select name="state" defaultValue={sp.state ?? ''} className="w-40" aria-label="Stock state">
          <option value="">All</option><option value="low">Low stock</option><option value="out">Out of stock</option>
        </Select>
      </FilterBar>
      <InventoryGrid rows={JSON.parse(JSON.stringify(data.rows))} canWrite={canWrite} />
      <Pagination page={page} total={data.total} perPage={data.perPage} href={(p) => `/inventory${qs(sp, { page: p })}`} />
      <Card title="Recent stock changes" className="mt-6">
        <ul className="divide-y divide-line text-sm">
          {history.map((h: any) => (
            <li key={h.id} className="flex justify-between py-1.5">
              <span className="font-mono text-xs">{h.sku}</span>
              <span>{h.oldQty ?? '—'} → <b>{h.newQty}</b> <span className="text-xs text-ink-3">({h.reason}{h.actorEmail ? `, ${h.actorEmail}` : ''})</span></span>
              <span className="text-xs text-ink-3">{dateTime(h.at)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
