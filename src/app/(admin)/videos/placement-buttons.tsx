'use client';
import { EntityFormButton, type FieldDef } from '@/components/entity-form';
import { ConfirmAction } from '@/components/client';
import type { EditorMedia } from '@/components/media';
import { toLocalInput } from '@/lib/format';
import { deletePlacementAction, savePlacementAction } from '../content/actions';

const fields: FieldDef[] = [
  { name: 'videoMediaId', label: 'Video', type: 'media', kind: 'video', folder: 'placements', purpose: 'cms' },
  { name: 'placement', label: 'Placement', type: 'select', required: true, options: [{ value: 'home_featured', label: 'Home Page Featured' }, { value: 'new_in', label: 'New In reel' }, { value: 'seasonal_offer', label: 'Seasonal Offer' }] },
  { name: 'title', label: 'Title', type: 'text' },
  { name: 'startsAt', label: 'Show from (IST)', type: 'datetime' },
  { name: 'endsAt', label: 'Show until (IST)', type: 'datetime' },
  { name: 'isActive', label: 'Active', type: 'checkbox' },
];

export function PlacementButtons({ mode, row, media }: { mode: 'add' | 'edit'; row?: any; media: Record<string, EditorMedia> }) {
  if (mode === 'add') return <EntityFormButton variant="primary" label="Add video" title="Add video placement" fields={fields} initial={{ placement: 'home_featured', isActive: true }} onSave={(v) => savePlacementAction(null, v)} />;
  return (
    <span className="mt-1 flex gap-1">
      <EntityFormButton variant="ghost" label="Edit" title="Edit placement" fields={fields} mediaInfo={media} initial={{ ...row, startsAt: toLocalInput(row.startsAt), endsAt: toLocalInput(row.endsAt) }} onSave={(v) => savePlacementAction(row.id, v)} />
      <ConfirmAction label="Remove" confirmText="Remove this video from the app slot?" action={() => deletePlacementAction(row.id)} />
    </span>
  );
}
