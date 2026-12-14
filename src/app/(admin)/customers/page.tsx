import { requireAdmin } from '@/server/auth';
import { listCustomers } from '@/server/repo/ops';
import { Empty, FilterBar, Input, PageHeader, Table, Td, Th } from '@/components/ui';
import { dateOnly, inr } from '@/lib/format';

export const metadata = { title: 'Customers' };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const { q } = await searchParams;
  const rows = await listCustomers(q);
  return (
    <>
      <PageHeader title="Customers" subtitle="Read-only until customer accounts are connected (Phase 5)." />
      <FilterBar><Input name="q" defaultValue={q} placeholder="Name, email or phone" className="w-64" aria-label="Search" /></FilterBar>
      {rows.length === 0 ? <Empty title="No customers yet" /> : (
        <Table>
          <thead><tr><Th>Name</Th><Th>Email</Th><Th>Phone</Th><Th>Tier</Th><Th className="text-right">Orders</Th><Th className="text-right">Lifetime value</Th><Th>Since</Th></tr></thead>
          <tbody>{rows.map((c: any) => <tr key={c.id}><Td>{c.name}</Td><Td className="text-xs">{c.email}</Td><Td className="text-xs">{c.phone}</Td><Td className="text-xs">{c.tier}</Td><Td className="text-right tabular">{c.orderCount}</Td><Td className="text-right tabular">{inr(c.lifetimeValue)}</Td><Td className="text-xs">{dateOnly(c.createdAt)}</Td></tr>)}</tbody>
        </Table>
      )}
    </>
  );
}
