import Link from 'next/link';
import { requireAdmin } from '@/server/auth';
import { listOrders } from '@/server/repo/ops';
import { Badge, Empty, FilterBar, Input, PageHeader, Pagination, Select, Table, Td, Th } from '@/components/ui';
import { ORDER_STATUSES } from '@/shared/constants';
import { dateTime, inr, qs } from '@/lib/format';

export const metadata = { title: 'Orders' };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const page = Number(sp.page ?? 1);
  const { rows, total } = await listOrders({ status: sp.status, q: sp.q, page });
  return (
    <>
      <PageHeader title="Orders" subtitle="Read-mostly for now: the app’s checkout isn’t connected yet (Phase 5), so these are demo orders from the app. You can update status, courier and AWB." />
      <FilterBar>
        <Input name="q" defaultValue={sp.q} placeholder="Order no., customer or AWB" className="w-60" aria-label="Search" />
        <Select name="status" defaultValue={sp.status ?? ''} className="w-56" aria-label="Status"><option value="">Any status</option>{ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>
      </FilterBar>
      {rows.length === 0 ? <Empty title="No orders" /> : (
        <Table>
          <thead><tr><Th>Order</Th><Th>Customer</Th><Th>Items</Th><Th className="text-right">Total</Th><Th>Status</Th><Th>Courier / AWB</Th><Th>Placed</Th></tr></thead>
          <tbody>
            {rows.map((o: any) => (
              <tr key={o.id} className="hover:bg-ivory-warm">
                <Td><Link href={`/orders/${o.id}`} className="font-medium hover:text-gold">{o.orderNumber}</Link> {o.isDemo && <Badge>demo</Badge>}</Td>
                <Td>{o.customerName ?? '—'}</Td>
                <Td className="tabular">{o.itemCount}</Td>
                <Td className="text-right tabular">{inr(o.total)}</Td>
                <Td><Badge tone={o.status === 'DELIVERED' ? 'success' : o.status === 'CANCELLED' ? 'danger' : 'gold'}>{o.status}</Badge></Td>
                <Td className="text-xs">{o.courierName ?? '—'} {o.awb && <span className="font-mono">· {o.awb}</span>}</Td>
                <Td className="text-xs text-ink-3">{dateTime(o.placedAt)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} total={total} perPage={30} href={(p) => `/orders${qs(sp, { page: p })}`} />
    </>
  );
}
