import { notFound } from 'next/navigation';
import { requireAdmin } from '@/server/auth';
import { getOrder } from '@/server/repo/ops';
import { Badge, Card, PageHeader, Table, Td, Th } from '@/components/ui';
import { can } from '@/shared/permissions';
import { dateTime, inr } from '@/lib/format';
import { OrderEdit } from './order-edit';

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await getOrder(id);
  if (!data) notFound();
  const { order: o, items, returns } = data;
  return (
    <>
      <PageHeader title={`Order ${o.orderNumber}`} crumbs={[{ href: '/orders', label: 'Orders' }, { label: o.orderNumber }]} subtitle={`Placed ${dateTime(o.placedAt)}${o.isDemo ? ' · demo data from the app' : ''}`} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-6">
          <Table>
            <thead><tr><Th>Item</Th><Th>Colour / size</Th><Th>Qty</Th><Th className="text-right">Price</Th><Th>Return rule</Th></tr></thead>
            <tbody>{items.map((i: any) => <tr key={i.id}><Td>{i.title}<div className="text-xs text-ink-3">{i.productSlug}</div></Td><Td className="text-xs">{i.color} · {i.size}</Td><Td>{i.qty}</Td><Td className="text-right tabular">{inr(i.unitPrice)}</Td><Td className="text-xs">{i.returnRule ?? '—'}</Td></tr>)}</tbody>
          </Table>
          <Card title="Totals">
            <dl className="grid grid-cols-2 gap-y-1 text-sm">
              <dt>Subtotal</dt><dd className="text-right tabular">{inr(o.subtotal)}</dd>
              <dt>Discount {o.promoCode && <Badge>{o.promoCode}</Badge>}</dt><dd className="text-right tabular">−{inr(o.discount)}</dd>
              <dt>Delivery</dt><dd className="text-right tabular">{inr(o.deliveryFee)}</dd>
              <dt className="font-semibold">Total</dt><dd className="text-right font-semibold tabular">{inr(o.total)}</dd>
              <dt className="text-ink-3">GST included</dt><dd className="text-right text-ink-3 tabular">{inr(o.gstIncluded)}</dd>
              <dt className="text-ink-3">Payment</dt><dd className="text-right text-ink-3">{o.paymentMethodLabel} · {o.transactionId}</dd>
            </dl>
          </Card>
          {returns.length > 0 && (
            <Card title="Return / exchange requests">
              {returns.map((r: any) => <p key={r.id} className="text-sm"><Badge tone="gold">{r.status}</Badge> {r.resolution} · {r.reason} {r.requestedSize && `→ size ${r.requestedSize}`}</p>)}
            </Card>
          )}
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Fulfilment">
            <OrderEdit id={o.id} initial={{ status: o.status, courierName: o.courierName ?? '', awb: o.awb ?? '' }} canWrite={can(admin.role, 'orders.write')} />
          </Card>
          <Card title="Customer">
            <p className="text-sm">{o.customerName ?? '—'}</p>
            <p className="text-xs text-ink-3">{o.customerEmail} {o.customerPhone}</p>
            {o.address && <p className="mt-2 text-xs text-ink-2">{[o.address.house, o.address.street, o.address.city, o.address.state, o.address.postalCode].filter(Boolean).join(', ')}</p>}
            <p className="mt-2 text-xs text-ink-3">ETA: {o.estimatedArrival ?? '—'}</p>
          </Card>
        </div>
      </div>
    </>
  );
}
