'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Field, Input, Select, Textarea, cx } from '@/components/ui';
import { Modal, Toggle, runSafely } from '@/components/client';
import { DropZone, MediaThumb, type EditorMedia } from '@/components/media';
import { NOTIFICATION_CATEGORIES, TAG_TONES } from '@/shared/constants';
import { saveNotificationAction } from '../actions';

export function Composer({ id, initial, media: initialMedia }: { id: string | null; initial: Record<string, any>; media: Record<string, EditorMedia> }) {
  const [f, setF] = useState(initial);
  const [media, setMedia] = useState(initialMedia);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const run = (mode: 'draft' | 'send' | 'schedule') => start(async () => {
    const r = await runSafely(() => saveNotificationAction(id, f, mode));
    if (r.error) { setErr(r.error); setConfirm(false); } else router.push('/notifications');
  });
  const tone: Record<string, string> = { sand: 'bg-sand text-ink', dark: 'bg-obsidian text-white', blush: 'bg-[#FADCD9] text-ink', light: 'bg-white text-ink border' };
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Category" required><Select value={f.category} onChange={(e) => set('category', e.target.value)}>{NOTIFICATION_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Tag"><Input value={f.tag} maxLength={20} onChange={(e) => set('tag', e.target.value.toUpperCase())} /></Field>
            <Field label="Tag tone"><Select value={f.tagTone} onChange={(e) => set('tagTone', e.target.value)}>{TAG_TONES.map((t) => <option key={t}>{t}</option>)}</Select></Field>
          </div>
          <Field label="Title" required className="md:col-span-2"><Input value={f.title} maxLength={80} onChange={(e) => set('title', e.target.value)} /></Field>
          <Field label="Message" required className="md:col-span-2" hint={`${(f.body ?? '').length}/240`}><Textarea rows={3} maxLength={240} value={f.body} onChange={(e) => set('body', e.target.value)} /></Field>
          <Field label="Image (optional)">
            <div className="flex gap-3">
              {f.imageMediaId && <MediaThumb m={media[f.imageMediaId]} className="aspect-square w-20" onRemove={() => set('imageMediaId', null)} />}
              <DropZone compact multiple={false} accept="image/*" folder="notifications" purpose="cms" onUploaded={(m) => { setMedia((x) => ({ ...x, [m.mediaId]: m })); set('imageMediaId', m.mediaId); }}><span>Upload image</span></DropZone>
            </div>
          </Field>
          <Field label="Tap opens (deep link)">
            <div className="flex gap-2">
              <Select value={f.targetType} onChange={(e) => set('targetType', e.target.value)} className="w-36">
                <option value="">Inbox only</option><option value="product">Product</option><option value="category">Category</option><option value="offers">Offer page</option><option value="screen">App screen</option>
              </Select>
              {['product', 'category', 'screen'].includes(f.targetType) && <Input value={f.targetValue} onChange={(e) => set('targetValue', e.target.value)} placeholder={f.targetType === 'product' ? 'product app id' : f.targetType === 'category' ? 'bras, nightwear…' : 'NewIn, OfferScreen…'} />}
            </div>
          </Field>
          <Field label="Audience"><Select value={f.audience} onChange={(e) => set('audience', e.target.value)}><option value="all">All shoppers</option><option value="women">Women shoppers</option><option value="men">Men shoppers</option><option value="kids">Kids shoppers</option></Select></Field>
          <div className="flex items-end"><Toggle checked={!!f.sendPush} onChange={(v) => set('sendPush', v)} label="Also send as a push notification" /></div>
          <Field label="Schedule for (IST, optional)"><Input type="datetime-local" value={f.scheduledAt} onChange={(e) => set('scheduledAt', e.target.value)} /></Field>
        </div>
        {err && <p className="mt-4 rounded-lg bg-danger-bg p-3 text-sm text-danger">{err}</p>}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button disabled={pending} onClick={() => run('draft')}>{pending ? 'Working…' : 'Save draft'}</Button>
          {f.scheduledAt && <Button variant="gold" disabled={pending} onClick={() => run('schedule')}>Schedule</Button>}
          <Button variant="primary" disabled={pending} onClick={() => setConfirm(true)}>Send now</Button>
        </div>
        <Modal open={confirm} onClose={() => setConfirm(false)} title="Send now?">
          <p className="text-sm text-ink-2">This sends “{f.title}” to {f.audience === 'all' ? 'all shoppers' : `${f.audience} shoppers`}{f.sendPush ? ' as a push notification and' : ''} into the app inbox. It can’t be unsent.</p>
          <div className="mt-5 flex justify-end gap-2"><Button onClick={() => setConfirm(false)}>Cancel</Button><Button variant="primary" disabled={pending} onClick={() => run('send')}>{pending ? 'Sending…' : 'Send'}</Button></div>
        </Modal>
      </Card>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-3">Inbox preview</p>
        <div className="rounded-2xl border border-line bg-white p-4">
          <span className={cx('rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide', tone[f.tagTone])}>{f.tag || f.category}</span>
          <p className="mt-2 font-serif">{f.title || 'Title'}</p>
          <p className="text-xs text-ink-2">{f.body || 'Message'}</p>
          {f.imageMediaId && media[f.imageMediaId] && <img src={media[f.imageMediaId].thumbUrl} alt="" className="mt-2 h-24 w-full rounded object-cover" />}
        </div>
      </div>
    </div>
  );
}
