'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, Input, Select, Textarea } from './ui';
import { Modal, Toggle, runSafely } from './client';
import { DropZone, MediaPicker, MediaThumb, type EditorMedia } from './media';

export type FieldDef =
  | { name: string; label: string; type: 'text' | 'number' | 'textarea' | 'datetime'; hint?: string; required?: boolean }
  | { name: string; label: string; type: 'select'; options: { value: string; label: string }[]; hint?: string; required?: boolean }
  | { name: string; label: string; type: 'list'; hint?: string; required?: boolean }
  | { name: string; label: string; type: 'checkbox'; hint?: string }
  | { name: string; label: string; type: 'media'; kind?: 'image' | 'video'; folder: string; purpose?: 'product' | 'cms'; hint?: string };

/** Small generic create/edit modal used by taxonomy, coupons, CMS sections and more. */
export function EntityFormButton({ label, title, fields, initial, onSave, variant = 'secondary', mediaInfo }: {
  label: React.ReactNode; title: string; fields: FieldDef[]; initial: Record<string, any>; onSave: (values: Record<string, any>) => Promise<{ error?: string }>;
  variant?: 'primary' | 'secondary' | 'ghost' | 'gold'; mediaInfo?: Record<string, EditorMedia | undefined>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)}>{label}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        {open && <EntityForm fields={fields} initial={initial} onSave={onSave} onDone={() => setOpen(false)} mediaInfo={mediaInfo} />}
      </Modal>
    </>
  );
}

export function EntityForm({ fields, initial, onSave, onDone, mediaInfo }: { fields: FieldDef[]; initial: Record<string, any>; onSave: (v: Record<string, any>) => Promise<{ error?: string }>; onDone?: () => void; mediaInfo?: Record<string, EditorMedia | undefined> }) {
  const [v, setV] = useState<Record<string, any>>(initial);
  const [media, setMedia] = useState<Record<string, EditorMedia | undefined>>(mediaInfo ?? {});
  const [picker, setPicker] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: string, val: unknown) => { setSaved(false); setV((x) => ({ ...x, [k]: val })); };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        start(async () => {
          const r = await runSafely(() => onSave(v));
          if (r.error) setError(r.error);
          else {
            setError(null);
            setSaved(true); // forms that stay on the page (settings, order fulfilment) confirm the save
            onDone?.();
            router.refresh();
          }
        });
      }}
    >
      {fields.map((f) => {
        const id = `f-${f.name}`;
        if (f.type === 'checkbox') return <Toggle key={f.name} checked={!!v[f.name]} onChange={(x) => set(f.name, x)} label={f.label} />;
        if (f.type === 'media') {
          const m = v[f.name] ? media[v[f.name]] : undefined;
          return (
            <Field key={f.name} label={f.label} hint={f.hint}>
              <div className="flex items-start gap-3">
                {v[f.name] && <MediaThumb m={m} className="aspect-[4/5] w-24" onRemove={() => set(f.name, null)} />}
                <div className="flex flex-col gap-2">
                  <DropZone compact multiple={false} accept={f.kind === 'video' ? 'video/mp4,video/quicktime' : 'image/*'} folder={f.folder} purpose={f.purpose ?? 'cms'} onUploaded={(mm) => { setMedia((x) => ({ ...x, [mm.mediaId]: mm })); set(f.name, mm.mediaId); }}>
                    <span>Upload {f.kind ?? 'image'}</span>
                  </DropZone>
                  <Button size="sm" variant="ghost" onClick={() => setPicker(f.name)}>Pick from library</Button>
                </div>
              </div>
              <MediaPicker open={picker === f.name} onClose={() => setPicker(null)} kind={f.kind ?? 'image'} purpose={f.purpose ?? 'cms'} onPick={(mm) => { setMedia((x) => ({ ...x, [mm.mediaId]: mm })); set(f.name, mm.mediaId); }} />
            </Field>
          );
        }
        return (
          <Field key={f.name} label={f.label} hint={f.hint} required={'required' in f && f.required} htmlFor={id}>
            {f.type === 'select' ? (
              <Select id={id} value={v[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)}>
                {!('required' in f && f.required) && <option value="">—</option>}
                {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            ) : f.type === 'textarea' ? (
              <Textarea id={id} value={v[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} />
            ) : f.type === 'list' ? (
              <Input id={id} value={Array.isArray(v[f.name]) ? v[f.name].join(', ') : v[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} placeholder="comma, separated, values" />
            ) : f.type === 'datetime' ? (
              <Input id={id} type="datetime-local" value={v[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} />
            ) : (
              <Input id={id} type={f.type} value={v[f.name] ?? ''} onChange={(e) => set(f.name, f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />
            )}
          </Field>
        );
      })}
      {error && <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger" role="alert">{error}</p>}
      <div className="flex items-center justify-end gap-2">
        {saved && !pending && !onDone && <span role="status" className="text-sm text-success">Saved.</span>}
        {onDone && <Button onClick={onDone}>Cancel</Button>}
        <Button type="submit" variant="primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  );
}
