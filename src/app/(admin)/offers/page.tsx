import { requireAdmin } from '@/server/auth';
import { listOffers } from '@/server/repo/promotions';
import { sql } from '@/server/db';
import { Badge, Card, PageHeader, Table, Td, Th } from '@/components/ui';
import { ConfirmAction } from '@/components/client';
import { can } from '@/shared/permissions';
import { dateTime } from '@/lib/format';
import { OfferBuilder } from './builder';
import { applyOfferAction, deleteOfferAction, revertOfferAction } from './actions';

export const metadata = { title: 'Offers' };

export default async function OffersPage() {
  const admin = await requireAdmin();
  const canPrice = can(admin.role, 'catalog.price');
  const [offers, products, categories, departments] = await Promise.all([
    listOffers(),
    sql`select id, title as label, style_code from products where status <> 'archived' order by title`,
    sql`select id, label from categories where archived_at is null order by sort_order`,
    sql`select id, label from departments order by sort_order`,
  ]);
  return (
    <>
      <PageHeader title="Offers" subtitle="Apply a % or flat discount off MRP to products, a category or a department. Applied products show the discount and appear on the app’s Offer screen. Revert restores the old prices." />
      {canPrice && (
        <Card title="New offer" className="mb-6">
          <OfferBuilder options={JSON.parse(JSON.stringify({ product: products, category: categories, department: departments }))} />
        </Card>
      )}
      <Table>
        <thead><tr><Th>Offer</Th><Th>Scope</Th><Th>Discount</Th><Th>Dates</Th><Th>Status</Th><Th></Th></tr></thead>
        <tbody>
          {offers.map((o: any) => (
            <tr key={o.id}>
              <Td className="font-medium">{o.name}{o.badgeText && <div className="text-xs text-ink-3">Badge: {o.badgeText}</div>}</Td>
              <Td className="text-xs">{o.scope}{o.scope !== 'all' && ` (${o.scopeIds.length})`}{o.productCount ? ` · ${o.productCount} products` : ''}</Td>
              <Td>{o.discountType === 'percent' ? `${o.discountPercent}% off MRP` : `₹${o.flatAmount} off MRP`}</Td>
              <Td className="text-xs">{o.startsAt ? dateTime(o.startsAt) : '—'} – {o.endsAt ? dateTime(o.endsAt) : '—'}</Td>
              <Td><Badge tone={o.status === 'applied' ? 'success' : o.status === 'reverted' ? 'neutral' : 'gold'}>{o.status}</Badge></Td>
              <Td className="whitespace-nowrap text-right">
                {canPrice && o.status !== 'applied' && <ConfirmAction variant="primary" label="Apply now" confirmText={`Change prices on every product in “${o.name}”? They update in the app right away.`} action={applyOfferAction.bind(null, o.id)} />}
                {canPrice && o.status === 'applied' && <ConfirmAction variant="secondary" label="Revert" confirmText="Restore the prices these products had before the offer?" action={revertOfferAction.bind(null, o.id)} />}
                {canPrice && o.status !== 'applied' && <ConfirmAction label="Delete" confirmText="Delete this offer?" action={deleteOfferAction.bind(null, o.id)} />}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="mt-3 text-xs text-ink-3">Offer dates are for your records and the Offers page countdown; prices change when you press Apply and revert when you press Revert.</p>
    </>
  );
}
