'use client';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Badge, Card, cx } from '@/components/ui';
import { ActionButton, ConfirmAction, Toggle, runSafely } from '@/components/client';
import { EntityFormButton, type FieldDef } from '@/components/entity-form';
import type { EditorMedia } from '@/components/media';
import { SECTION_TYPES } from '@/shared/constants';
import { dateTime, toLocalInput } from '@/lib/format';
import { deleteSectionAction, moveSectionAction, saveSectionAction, toggleSectionAction } from '../actions';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';

export function SectionsEditor({ page, sections, media, slugs, categories, canWrite }: {
  page: string; sections: any[]; media: Record<string, EditorMedia>; slugs: Record<string, string>; categories: any[]; canWrite: boolean;
}) {
  const ids = sections.map((s) => s.id);
  const [, start] = useTransition();
  const router = useRouter();
  const fields: FieldDef[] = [
    { name: 'sectionType', label: 'Section type', type: 'select', required: true, options: SECTION_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') })) },
    { name: 'title', label: 'Title', type: 'text' },
    { name: 'subtitle', label: 'Subtitle', type: 'text' },
    { name: 'ctaLabel', label: 'Button label', type: 'text', hint: 'e.g. SHOP NOW, VIEW ALL' },
    { name: 'mediaId', label: 'Image', type: 'media', folder: `pages/${page}`, purpose: 'cms' },
    { name: 'textInImage', label: 'Text is part of the image (the app shows the image only, without the title/button on top)', type: 'checkbox' },
    { name: 'videoMediaId', label: 'Video (optional)', type: 'media', kind: 'video', folder: `pages/${page}/video`, purpose: 'cms' },
    { name: 'targetType', label: 'Tap goes to', type: 'select', options: [
      { value: 'category', label: 'Category listing' }, { value: 'product', label: 'Product' }, { value: 'collection', label: 'Collection' },
      { value: 'offers', label: 'Offer page' }, { value: 'screen', label: 'App screen' }, { value: 'url', label: 'External URL' },
    ] },
    { name: 'targetValue', label: 'Target', type: 'text', hint: `Category key (${[...new Set(['all', 'men', 'offers', ...categories.map((c) => c.appCategoryKey)])].join(', ')}), product app id, collection slug, screen name (NewIn, OfferScreen…) or https URL` },
    { name: 'targetTitle', label: 'Listing title (category targets)', type: 'text' },
    { name: 'railMode', label: 'Products in this section', type: 'select', options: [{ value: 'none', label: 'None' }, { value: 'rule', label: 'Rule-based (automatic)' }, { value: 'manual', label: 'Hand-picked' }] },
    { name: 'railFlag', label: 'Rule: flag', type: 'select', options: [{ value: 'is_new', label: 'New In' }, { value: 'is_bestseller', label: 'Best Seller' }, { value: 'is_featured', label: 'Featured' }, { value: 'is_offer', label: 'On offer' }, { value: 'back_in_stock', label: 'Back in stock (14 days)' }] },
    { name: 'railCategory', label: 'Rule: category key', type: 'text' },
    { name: 'railDepartment', label: 'Rule: department', type: 'select', options: [{ value: 'women', label: 'Women' }, { value: 'men', label: 'Men' }, { value: 'kids', label: 'Kids' }] },
    { name: 'railLimit', label: 'Rule: how many', type: 'number' },
    { name: 'manualProducts', label: 'Hand-picked product app ids', type: 'text', hint: 'comma separated, in order, e.g. mulberry-silk-slip, onyx-balcony-bra' },
    { name: 'startsAt', label: 'Show from (IST, optional)', type: 'datetime' },
    { name: 'endsAt', label: 'Show until (IST, optional)', type: 'datetime' },
    { name: 'isActive', label: 'Active', type: 'checkbox' },
  ];
  const toForm = (s: any) => ({
    sectionType: s.sectionType, title: s.title ?? '', subtitle: s.subtitle ?? '', ctaLabel: s.ctaLabel ?? '', mediaId: s.mediaId, videoMediaId: s.videoMediaId,
    targetType: s.target?.type ?? '', targetValue: s.target?.category ?? s.target?.productId ?? s.target?.slug ?? s.target?.screen ?? s.target?.url ?? '', targetTitle: s.target?.title ?? '',
    railMode: s.productQuery ? 'rule' : s.productIds?.length ? 'manual' : 'none', railFlag: s.productQuery?.flag ?? '', railCategory: s.productQuery?.category ?? '',
    railDepartment: s.productQuery?.department ?? '', railLimit: s.productQuery?.limit ?? 8, manualProducts: (s.productIds ?? []).map((id: string) => slugs[id]).filter(Boolean).join(', '),
    startsAt: toLocalInput(s.startsAt), endsAt: toLocalInput(s.endsAt), isActive: s.isActive, textInImage: !!s.extra?.textInImage,
  });

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card title={`${sections.length} sections`} padded={false} actions={canWrite && <EntityFormButton variant="primary" label="Add section" title="Add section" fields={fields} initial={{ sectionType: 'banner', isActive: true, railMode: 'none', railLimit: 8 }} onSave={(v) => saveSectionAction(page, null, v)} />}>
        <ol className="divide-y divide-line">
          {sections.map((s, i) => (
            <li key={s.id} className={cx('flex items-center gap-3 px-4 py-3', !s.isLiveNow && 'bg-ivory-warm/60')}>
              <span className="w-6 text-center text-xs text-ink-3 tabular">{i + 1}</span>
              <div className="h-14 w-12 shrink-0 overflow-hidden rounded bg-sand">{s.imageUrl && <img src={s.imageUrl} alt="" className="h-full w-full object-cover" />}</div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{s.title || <span className="text-ink-3">(no title)</span>}</p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
                  <Badge>{s.sectionType.replace(/_/g, ' ')}</Badge>
                  {s.videoUrl && <Badge tone="gold">video</Badge>}
                  {s.extra?.textInImage && <Badge>text in image</Badge>}
                  {s.imageNeedsReplacement && <Badge tone="warn">replace image</Badge>}
                  {s.productQuery && <span>rule: {s.productQuery.flag ?? ''} {s.productQuery.category ?? ''} {s.productQuery.department ?? ''} ×{s.productQuery.limit}</span>}
                  {s.productIds?.length > 0 && <span>{s.productIds.length} hand-picked</span>}
                  {s.target && <span>→ {s.target.type}{s.target.category ? `: ${s.target.category}` : s.target.productId ? `: ${s.target.productId}` : s.target.screen ? `: ${s.target.screen}` : ''}</span>}
                  {(s.startsAt || s.endsAt) && <span>{s.startsAt ? dateTime(s.startsAt) : '…'} – {s.endsAt ? dateTime(s.endsAt) : '…'}</span>}
                  {s.isActive && !s.isLiveNow && <Badge tone="warn">outside dates</Badge>}
                </p>
              </div>
              {canWrite && (
                <div className="flex shrink-0 items-center gap-1">
                  <Toggle checked={s.isActive} onChange={(v) => start(async () => { const r = await runSafely(() => toggleSectionAction(page, s.id, v)); if (r?.error) alert(`Could not change “${s.title || s.sectionType}”: ${r.error}`); router.refresh(); })} label={<span className="sr-only">Active</span>} />
                  <ActionButton variant="ghost" label="Move up" action={() => moveSectionAction(page, ids, i, -1)}><ArrowUp size={13} aria-hidden /></ActionButton>
                  <ActionButton variant="ghost" label="Move down" action={() => moveSectionAction(page, ids, i, 1)}><ArrowDown size={13} aria-hidden /></ActionButton>
                  <EntityFormButton variant="ghost" label="Edit" title="Edit section" fields={fields} initial={toForm(s)} mediaInfo={media} onSave={(v) => saveSectionAction(page, s.id, v)} />
                  <ConfirmAction label="Delete" confirmText="Delete this section from the app screen?" action={() => deleteSectionAction(page, s.id)} />
                </div>
              )}
            </li>
          ))}
        </ol>
      </Card>
      <aside className="xl:sticky xl:top-20 xl:self-start">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-3">Phone preview (live sections)</p>
        <div className="mx-auto w-[300px] rounded-[36px] border-[10px] border-obsidian bg-[#FBF9F5] shadow-xl">
          <div className="h-[580px] space-y-2 overflow-y-auto rounded-[26px] p-3">
            {sections.filter((s) => s.isLiveNow).map((s) => <PreviewBlock key={s.id} s={s} />)}
          </div>
        </div>
      </aside>
    </div>
  );
}

function PreviewBlock({ s }: { s: any }) {
  const t = s.sectionType;
  if (t === 'story' || t === 'circle' || t === 'highlight')
    return (
      <div className="inline-flex w-1/4 flex-col items-center p-1 align-top">
        <div className="h-12 w-12 overflow-hidden rounded-full border-2 border-gold bg-sand">{s.imageUrl && <img src={s.imageUrl} alt="" className="h-full w-full object-cover" />}</div>
        <span className="mt-1 text-center text-[8px] font-semibold leading-tight">{s.title}</span>
      </div>
    );
  if (t === 'filter_chip') return <span className="mr-1 inline-block rounded-full border border-line-strong bg-white px-2 py-0.5 text-[9px]">{s.title}</span>;
  if (t === 'product_rail')
    return (
      <div>
        {s.subtitle && <p className="text-[8px] font-semibold tracking-widest text-gold">{s.subtitle}</p>}
        <p className="font-serif text-sm">{s.title}</p>
        <div className="mt-1 flex gap-1.5">{[0, 1, 2].map((i) => <div key={i} className="h-20 w-16 rounded bg-sand" />)}</div>
      </div>
    );
  if (t === 'edit_list') return <div className="border-b border-line py-1.5"><p className="font-serif text-xs">{s.title}</p><p className="text-[9px] text-ink-3">{s.subtitle}</p></div>;
  const h = t === 'hero' ? 'h-48' : t === 'split_banner' || t === 'category_tile' ? 'h-24 inline-block w-[49%] mr-[1%] align-top' : 'h-28';
  return (
    <div className={cx('relative overflow-hidden rounded-lg bg-sand', h)}>
      {s.videoUrl ? <video src={s.videoUrl} muted autoPlay loop playsInline className="h-full w-full object-cover" /> : s.imageUrl && <img src={s.imageUrl} alt="" className="h-full w-full object-cover" />}
      {s.title && !s.extra?.textInImage && <span className="absolute bottom-1.5 left-2 font-serif text-xs text-white drop-shadow">{s.title}</span>}
      {t === 'video_reel' && !s.videoUrl && <span className="absolute inset-0 grid place-items-center text-[10px] text-ink-3">video slot (empty)</span>}
    </div>
  );
}
