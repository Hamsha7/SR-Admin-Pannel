'use client';
import { EntityForm } from '@/components/entity-form';
import { ORDER_STATUSES } from '@/shared/constants';
import { updateOrderAction } from '../../ops-actions';

export function OrderEdit({ id, initial, canWrite }: { id: string; initial: Record<string, string>; canWrite: boolean }) {
  if (!canWrite) return <p className="text-sm">{initial.status} · {initial.courierName} {initial.awb}</p>;
  return (
    <EntityForm
      fields={[
        { name: 'status', label: 'Status', type: 'select', required: true, options: ORDER_STATUSES.map((s) => ({ value: s, label: s })) },
        { name: 'courierName', label: 'Courier', type: 'text' },
        { name: 'awb', label: 'AWB / tracking number', type: 'text' },
      ]}
      initial={initial}
      onSave={(v) => updateOrderAction(id, v)}
    />
  );
}
