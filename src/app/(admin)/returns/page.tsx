import { requireAdmin } from '@/server/auth';
import { listReturns } from '@/server/repo/ops';
import { Badge, Empty, PageHeader, Table, Td, Th } from '@/components/ui';
import { can } from '@/shared/permissions';
import { dateTime } from '@/lib/format';
import { ReturnActions } from './return-actions';
import Link from 'next/link';

export const metadata = { title: 'Returns' };

export default async function ReturnsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const admin = await requireAdmin();
  const { status } = await searchParams;
  const rows = await listReturns(status);
  const canWrite = can(admin.role, 'orders.write');
  return (
    <>
      <PageHeader title="Returns & exchanges" subtitle="Approval respects each product’s return rule: sealed-only / non-returnable items and requests after the 7- or 14-day window are refused." />
      {rows.length === 0 ? <Empty title="No return requests" /> : (
        <Table>
          <thead><tr><Th>Order</Th><Th>Item</Th><Th>Request</Th><Th>Rule</Th><Th>Requested</Th><Th>Status</Th><Th></Th></tr></thead>
          <tbody>
            {rows.map((r: any) => (
              <tr key={r.id}>
                <Td><Link className="hover:text-gold" href={`/orders/${r.orderId}`}>{r.orderNumber}</Link></Td>
                <Td>{r.title}<div className="text-xs text-ink-3">{r.color} · {r.size}</div></Td>
                <Td className="text-xs">{r.resolution}{r.requestedSize && ` → ${r.requestedSize}`}<div className="text-ink-3">{r.reason}</div></Td>
                <Td className="text-xs">{r.ruleLabel ?? '—'}</Td>
                <Td className="text-xs">{dateTime(r.createdAt)}</Td>
                <Td><Badge tone={r.status === 'approved' || r.status === 'completed' ? 'success' : r.status === 'rejected' ? 'danger' : 'gold'}>{r.status}</Badge>{r.decisionNote && <div className="text-xs text-ink-3">{r.decisionNote}</div>}</Td>
                <Td>{canWrite && <ReturnActions id={r.id} status={r.status} />}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
