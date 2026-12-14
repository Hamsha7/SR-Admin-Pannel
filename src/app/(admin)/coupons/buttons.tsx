'use client';
import { EntityFormButton, type FieldDef } from '@/components/entity-form';
import { ConfirmAction } from '@/components/client';
import { deleteCouponAction, saveCouponAction } from './actions';

const fields: FieldDef[] = [
  { name: 'code', label: 'Code', type: 'text', required: true, hint: '3–20 capital letters / digits' },
  { name: 'discountType', label: 'Type', type: 'select', required: true, options: [{ value: 'flat', label: 'Flat ₹ off' }, { value: 'percent', label: '% off' }] },
  { name: 'amount', label: 'Flat amount (₹)', type: 'number' },
  { name: 'percent', label: 'Percent', type: 'number' },
  { name: 'maxDiscount', label: 'Max discount (₹, for %)', type: 'number' },
  { name: 'discountText', label: 'Discount text shown in app', type: 'text', required: true, hint: 'e.g. ₹500 off, 15% Courtesy' },
  { name: 'minOrder', label: 'Minimum order (₹)', type: 'number' },
  { name: 'description', label: 'Description', type: 'textarea' },
  { name: 'startsAt', label: 'Starts (IST)', type: 'datetime' },
  { name: 'endsAt', label: 'Ends (IST)', type: 'datetime' },
  { name: 'usageLimit', label: 'Total uses allowed', type: 'number' },
  { name: 'perUserLimit', label: 'Uses per customer', type: 'number' },
  { name: 'isActive', label: 'Active', type: 'checkbox' },
];

export function CouponButtons({ row }: { row?: any }) {
  if (!row) return <EntityFormButton variant="primary" label="Add coupon" title="Add coupon" fields={fields} initial={{ discountType: 'flat', isActive: true, minOrder: 0 }} onSave={(v) => saveCouponAction(null, v)} />;
  return (
    <span className="inline-flex gap-1">
      <EntityFormButton variant="ghost" label="Edit" title={`Edit ${row.code}`} fields={fields} initial={row} onSave={(v) => saveCouponAction(row.id, v)} />
      <ConfirmAction label="Delete" confirmText={`Delete coupon ${row.code}? Customers won’t be able to use it.`} action={() => deleteCouponAction(row.id)} />
    </span>
  );
}
