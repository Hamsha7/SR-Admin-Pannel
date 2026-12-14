'use client';
import { EntityForm } from '@/components/entity-form';
import { saveSettingsAction } from '../ops-actions';

export function SettingsForm({ initial, canWrite }: { initial: Record<string, any>; canWrite: boolean }) {
  if (!canWrite) return <pre className="overflow-x-auto text-xs">{JSON.stringify(initial, null, 2)}</pre>;
  return (
    <EntityForm
      initial={{ ...initial, gstPercent: Number(initial.gstPercent) }}
      onSave={saveSettingsAction}
      fields={[
        { name: 'deliveryFeeStandard', label: 'Standard delivery fee (₹)', type: 'number' },
        { name: 'deliveryFeeExpress', label: 'Express delivery fee (₹)', type: 'number' },
        { name: 'deliveryFeeSameday', label: 'Same-day valet fee (₹)', type: 'number' },
        { name: 'freeDeliveryThreshold', label: 'Free delivery above (₹, optional)', type: 'number' },
        { name: 'gstPercent', label: 'GST % (included in prices)', type: 'number' },
        { name: 'giftWrapPrice', label: 'Gift wrap fee (₹)', type: 'number' },
        { name: 'supportPhone', label: 'Support phone', type: 'text' },
        { name: 'supportEmail', label: 'Support email', type: 'text' },
        { name: 'appMinVersion', label: 'Minimum app version', type: 'text', hint: 'Older apps can prompt users to update' },
        { name: 'specTitleDescription', label: 'Product page section 1 heading', type: 'text', hint: 'e.g. Atelier Description & Design Notes' },
        { name: 'specTitleFabric', label: 'Product page section 2 heading', type: 'text', hint: 'e.g. Fabric, Traceability & Craft' },
        { name: 'specTitleCare', label: 'Product page section 3 heading', type: 'text', hint: 'e.g. Preservation & Care Rituals' },
        { name: 'specTitleDelivery', label: 'Product page section 4 heading', type: 'text', hint: 'e.g. Complimentary Delivery & Doorstep Fitting' },
        { name: 'defaultDeliveryNote', label: 'Default delivery & fitting text', type: 'textarea', hint: 'Used on every product that has no text of its own' },
        { name: 'defaultFitNote', label: 'Default Fit Intelligence note', type: 'textarea', hint: '{size} is replaced by the selected size' },
        { name: 'termsText', label: 'Terms of service', type: 'textarea' },
        { name: 'privacyText', label: 'Privacy policy', type: 'textarea' },
        { name: 'returnsText', label: 'Returns policy', type: 'textarea' },
      ]}
    />
  );
}
