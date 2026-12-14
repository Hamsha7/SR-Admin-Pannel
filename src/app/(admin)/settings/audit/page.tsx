import { requireAdmin } from '@/server/auth';
import { listAudit } from '@/server/repo/ops';
import { FilterBar, Input, PageHeader, Pagination, Table, Td, Th } from '@/components/ui';
import { dateTime, qs } from '@/lib/format';

export const metadata = { title: 'Audit log' };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ entity?: string; q?: string; page?: string }> }) {
  await requireAdmin('audit.read');
  const sp = await searchParams;
  const page = Number(sp.page ?? 1);
  const { rows, total } = await listAudit({ entity: sp.entity, q: sp.q, page });
  return (
    <>
      <PageHeader title="Audit log" subtitle="Every write in the admin panel, with who did it and the before/after values." />
      <FilterBar>
        <Input name="q" defaultValue={sp.q} placeholder="Email, action or record id" className="w-64" aria-label="Search" />
        <Input name="entity" defaultValue={sp.entity} placeholder="Table, e.g. products" className="w-48" aria-label="Entity" />
      </FilterBar>
      <Table>
        <thead><tr><Th>When</Th><Th>Who</Th><Th>Action</Th><Th>Record</Th><Th>Change</Th></tr></thead>
        <tbody>
          {rows.map((a: any) => (
            <tr key={a.id} className="align-top">
              <Td className="text-xs whitespace-nowrap">{dateTime(a.at)}</Td>
              <Td className="text-xs">{a.actorEmail}</Td>
              <Td className="text-xs font-medium">{a.action}</Td>
              <Td className="text-xs">{a.entity}<div className="max-w-[12rem] truncate font-mono text-[10px] text-ink-3">{a.entityId}</div></Td>
              <Td>
                <details className="text-xs">
                  <summary className="cursor-pointer text-gold">view</summary>
                  <pre className="mt-1 max-h-64 max-w-xl overflow-auto rounded bg-ivory-warm p-2 text-[10px]">{JSON.stringify(diff(a.before, a.after), null, 2)}</pre>
                </details>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Pagination page={page} total={total} perPage={50} href={(p) => `/settings/audit${qs(sp, { page: p })}`} />
    </>
  );
}

function diff(before: any, after: any) {
  if (!before || !after || typeof before !== 'object' || typeof after !== 'object') return { before, after };
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (['updated_at', 'updatedAt', 'version'].includes(k)) continue;
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out[k] = { from: before[k], to: after[k] };
  }
  return out;
}
