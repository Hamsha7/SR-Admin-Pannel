import { requireAdmin } from '@/server/auth';
import { listCoupons } from '@/server/repo/promotions';
import { Badge, PageHeader, Table, Td, Th } from '@/components/ui';
import { can } from '@/shared/permissions';
import { dateTime, inr, toLocalInput } from '@/lib/format';
import { CouponButtons } from './buttons';

export const metadata = { title: 'Coupons' };

export default async function CouponsPage() {
  const admin = await requireAdmin();
  const rows = await listCoupons();
  const canWrite = can(admin.role, 'promotions.write');
  return (
    <>
      <PageHeader title="Coupons" subtitle="Codes customers can apply in the bag. Same shape as the app’s coupons, plus dates and usage limits." actions={canWrite && <CouponButtons />} />
      <Table>
        <thead><tr><Th>Code</Th><Th>Discount</Th><Th>Min order</Th><Th>Description</Th><Th>Valid</Th><Th>Usage</Th><Th>Status</Th><Th></Th></tr></thead>
        <tbody>
          {rows.map((c: any) => (
            <tr key={c.id}>
              <Td className="font-mono font-semibold">{c.code}</Td>
              <Td>{c.discountText}<div className="text-xs text-ink-3">{c.discountType === 'flat' ? inr(c.amount) : `${c.percent}%${c.maxDiscount ? ` (max ${inr(c.maxDiscount)})` : ''}`}</div></Td>
              <Td className="tabular">{inr(c.minOrder)}</Td>
              <Td className="max-w-xs text-xs text-ink-2">{c.description}</Td>
              <Td className="text-xs">{c.startsAt ? dateTime(c.startsAt) : 'now'} – {c.endsAt ? dateTime(c.endsAt) : 'no end'}</Td>
              <Td className="text-xs tabular">{c.usedCount}{c.usageLimit ? ` / ${c.usageLimit}` : ''}{c.perUserLimit ? ` · ${c.perUserLimit}/user` : ''}</Td>
              <Td>{c.isActive ? <Badge tone="success">Active</Badge> : <Badge>Off</Badge>}</Td>
              <Td className="whitespace-nowrap text-right">{canWrite && <CouponButtons row={JSON.parse(JSON.stringify({ ...c, startsAt: toLocalInput(c.startsAt), endsAt: toLocalInput(c.endsAt) }))} />}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
