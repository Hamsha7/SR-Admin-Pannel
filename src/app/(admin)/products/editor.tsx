'use client';
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, TriangleAlert, Star } from 'lucide-react';
import { Badge, Button, Card, Field, Input, Select, StatusBadge, Textarea, cx } from '@/components/ui';
import { ChipsInput, Toggle, useUnsavedWarning } from '@/components/client';
import { DropZone, MediaPicker, MediaThumb, type EditorMedia } from '@/components/media';
import { publishChecklist, HEX_RE, type ProductInput } from '@/shared/schemas';
import { BADGE_TONES, MAX_IMAGES_PER_GROUP, MEDIA_ROLES, VIDEO_PLACEMENT_LABELS } from '@/shared/constants';
import { calcDiscountPercent, generateSku, slugify } from '@/shared/generators';
import { inr, toLocalInput, fromLocalInput, dateTime } from '@/lib/format';
import { saveProductAction, suggestStyleCodeAction } from './actions';
import type { EditorContext } from '@/server/repo/products';

type Ctx = EditorContext;
type Media = ProductInput['media'][number];
type Variant = ProductInput['variants'][number];

const TABS = [
  ['basic', 'Basic details'], ['details', 'Product page text'], ['price', 'Price & offer'], ['variants', 'Colours, sizes & stock'],
  ['images', 'Photos by colour'], ['video', 'Video'], ['specs', 'Fit attributes'], ['policy', 'Return policy'], ['visibility', 'Visibility & publish'],
] as const;
type Tab = (typeof TABS)[number][0];

const TAB_OF_CHECK: Record<string, Tab> = {
  styleCode: 'basic', title: 'basic', department: 'basic', category: 'basic', description: 'details', mainImage: 'images', colorImages: 'images',
  price: 'price', mrp: 'price', sizes: 'variants', colors: 'variants', variants: 'variants', fabric: 'details', care: 'details',
  highlights: 'details', fabricStory: 'details', careRituals: 'details',
  attributes: 'specs', returnRule: 'policy', video: 'video', detailImages: 'images',
};

const blank = (ctx: Ctx): ProductInput => ({
  styleCode: '', slug: '', brand: ctx.brands[0] ?? 'Saint Roman Atelier', title: '', subtitle: undefined, departmentId: ctx.departments[0]?.id ?? '',
  categoryId: '', garmentTypeId: null, description: '', fabricType: '', compositionCare: '', highlights: ['', '', ''],
  fabricStory: '', careRituals: '', deliveryNote: '', fitNote: '', extraSections: [], recommendPercent: null, baseRating: 0, baseReviewCount: 0, searchTags: [], relatedIds: [],
  price: 0, mrp: 0, discountOverride: null, badgeText: undefined, badgeTone: null, colors: [{ name: '', hex: '#EDDDC9', isDefault: true }],
  sizes: [], customSizes: [], popularSize: null, variants: [], media: [], videoPlacements: [], attributes: {}, returnRuleId: null,
  isActive: true, isNew: true, isFeatured: false, isBestseller: false, isOffer: false, status: 'draft', publishAt: null, unpublishAt: null,
  sortWeight: 0, notification: { send: false, title: '', body: '', audience: 'all', when: 'publish' },
});

export function ProductEditor({ ctx, initial, initialMedia, meta, canPrice }: {
  ctx: Ctx; initial: ProductInput | null; initialMedia: Record<string, EditorMedia>; meta: { isLive: boolean; updatedAt: string; notificationStatus: string | null; ratingAvg: number; reviewCount: number } | null; canPrice: boolean;
}) {
  const router = useRouter();
  const [p, setP] = useState<ProductInput>(() => {
    const base = initial ?? blank(ctx);
    return { ...base, highlights: base.highlights.length ? base.highlights : ['', '', ''] };
  });
  const [media, setMedia] = useState<Record<string, EditorMedia>>(initialMedia);
  const [tab, setTab] = useState<Tab>('basic');
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ error?: string; blockers?: string[]; ok?: string } | null>(null);
  const [pending, start] = useTransition();
  const [savingAs, setSavingAs] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(!!initial);
  useUnsavedWarning(dirty);

  const set = <K extends keyof ProductInput>(k: K, v: ProductInput[K]) => {
    setP((x) => ({ ...x, [k]: v }));
    setDirty(true);
  };
  const category = ctx.categories.find((c: any) => c.id === p.categoryId) as any;
  const categorySizes: string[] = category?.sizeSystemSizes ?? [];
  const attrDefs = ctx.attributes.filter((a: any) => a.categoryId === p.categoryId) as any[];
  const garmentTypes = ctx.garmentTypes.filter((g: any) => g.categoryId === p.categoryId) as any[];
  const deptCategories = ctx.categories.filter((c: any) => c.departmentId === p.departmentId) as any[];
  const prefix: string = category?.stylePrefix ?? 'GEN';

  const checklist = useMemo(
    () => publishChecklist({ ...p, highlights: p.highlights.filter(Boolean) }, {
      categorySizes,
      requiredAttributes: attrDefs.filter((a) => a.required).map((a) => ({ id: a.id, label: a.label })),
    }),
    [p, categorySizes, attrDefs],
  );
  const blockers = checklist.filter((c) => c.level === 'error' && !c.ok);
  const warnings = checklist.filter((c) => c.level === 'warning' && !c.ok);
  const done = checklist.filter((c) => c.level === 'error' && c.ok).length;
  const totalRequired = checklist.filter((c) => c.level === 'error').length;

  // ---------- variants ----------
  const rebuildVariants = (colors: ProductInput['colors'], sizes: string[], prev: Variant[], title = p.title) => {
    const byKey = new Map(prev.map((v) => [`${v.colorName}|${v.size}`, v]));
    const out: Variant[] = [];
    for (const c of colors) {
      if (!c.name) continue;
      for (const s of sizes) out.push(byKey.get(`${c.name}|${s}`) ?? { colorName: c.name, size: s, sku: generateSku(prefix, title || 'Product', c.name, s), stockQty: 0, lowStockThreshold: 3, isActive: true });
    }
    return out;
  };
  const setColors = (colors: ProductInput['colors']) => {
    setP((x) => ({ ...x, colors, variants: rebuildVariants(colors, x.sizes, x.variants) }));
    setDirty(true);
  };
  const renameColor = (i: number, name: string) => {
    setP((x) => {
      const old = x.colors[i].name;
      const colors = x.colors.map((c, j) => (j === i ? { ...c, name } : c));
      const variants = x.variants.map((v) => (v.colorName === old && old ? { ...v, colorName: name } : v));
      const m = x.media.map((mm) => (mm.colorName === old && old ? { ...mm, colorName: name } : mm));
      return { ...x, colors, variants: rebuildVariants(colors, x.sizes, variants), media: m };
    });
    setDirty(true);
  };
  const setSizes = (sizes: string[]) => {
    const ordered = [...categorySizes, ...p.customSizes].filter((s) => sizes.includes(s));
    setP((x) => ({ ...x, sizes: ordered, popularSize: x.popularSize && ordered.includes(x.popularSize) ? x.popularSize : null, variants: rebuildVariants(x.colors, ordered, x.variants) }));
    setDirty(true);
  };
  const updateVariant = (colorName: string, size: string, patch: Partial<Variant>) => {
    setP((x) => ({ ...x, variants: x.variants.map((v) => (v.colorName === colorName && v.size === size ? { ...v, ...patch } : v)) }));
    setDirty(true);
  };

  // ---------- media ----------
  const addMedia = (m: EditorMedia, item: Omit<Media, 'mediaId' | 'sortOrder' | 'kind' | 'autoplayMuted' | 'loop'> & Partial<Media>) => {
    setMedia((x) => ({ ...x, [m.mediaId]: m }));
    setP((x) => {
      const next = { mediaId: m.mediaId, kind: m.kind, autoplayMuted: true, loop: true, sortOrder: x.media.length, ...item };
      if (m.kind === 'image' && next.role !== 'main') {
        const sameGroup = x.media.filter((mm) => mm.kind === 'image' && mm.role !== 'main' && (mm.colorName ?? null) === (next.colorName ?? null));
        if (sameGroup.length >= MAX_IMAGES_PER_GROUP) return x; // group is full
        if (next.role === 'front' && sameGroup.some((mm) => mm.role === 'front')) next.role = 'angle';
      }
      return { ...x, media: [...x.media, next] };
    });
    setDirty(true);
  };
  const removeMedia = (idx: number) => {
    setP((x) => ({ ...x, media: x.media.filter((_, i) => i !== idx).map((m, i) => ({ ...m, sortOrder: i })) }));
    setDirty(true);
  };
  /** Drag-and-drop reorder inside one photo group: take the item at `from`, put it where `to` is. */
  const reorderMedia = (from: number, to: number) => {
    setP((x) => {
      const arr = [...x.media];
      const [moved] = arr.splice(from, 1);
      arr.splice(to, 0, moved);
      return { ...x, media: arr.map((m, i) => ({ ...m, sortOrder: i })) };
    });
    setDirty(true);
  };
  const patchMedia = (idx: number, patch: Partial<Media>) => {
    setP((x) => ({ ...x, media: x.media.map((m, i) => (i === idx ? { ...m, ...patch } : m)) }));
    setDirty(true);
  };
  const moveMedia = (idx: number, dir: -1 | 1, sameGroup: (m: Media) => boolean) => {
    setP((x) => {
      const arr = [...x.media];
      let j = idx + dir;
      while (j >= 0 && j < arr.length && !sameGroup(arr[j])) j += dir;
      if (j < 0 || j >= arr.length) return x;
      [arr[idx], arr[j]] = [arr[j], arr[idx]];
      return { ...x, media: arr.map((m, i) => ({ ...m, sortOrder: i })) };
    });
    setDirty(true);
  };
  const defaultColor = p.colors.find((c) => c.isDefault) ?? p.colors[0];

  // ---------- save ----------
  const save = (intent: 'draft' | 'publish' | 'schedule') => {
    // set outside the transition so the button label changes right away
    setSavingAs(intent);
    start(async () => {
      setResult(null);
      setErrors({});
      const payload = { ...p, highlights: p.highlights.filter((h) => h.trim()), extraSections: p.extraSections.filter((x) => x.title.trim() || x.body.trim()), subtitle: p.subtitle || undefined, badgeText: p.badgeText || undefined };
      let res: Awaited<ReturnType<typeof saveProductAction>>;
      try {
        res = await saveProductAction(payload, intent);
      } catch (e) {
        const msg = (e as Error).message ?? '';
        res = { ok: false, error: /failed to fetch|network/i.test(msg) ? 'Could not reach the server. Check your connection and try again.' : msg || 'Saving failed. Please try again.' };
      } finally {
        setSavingAs(null);
      }
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        setResult({ error: res.error, blockers: res.blockers });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setDirty(false);
      setResult({ ok: res.status === 'published' ? 'Saved and live in the app.' : res.status === 'scheduled' ? 'Saved and scheduled.' : 'Saved.' });
      if (!p.id) router.replace(`/products/${res.id}?saved=1`);
      else {
        setP((x) => ({ ...x, status: res.status as ProductInput['status'] }));
        router.refresh();
      }
    });
  };

  const err = (k: string) => errors[k];
  const discount = p.discountOverride ?? calcDiscountPercent(Number(p.price) || 0, Number(p.mrp) || 0);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0">
        {/* sticky action bar */}
        <div className="sticky top-14 z-10 -mx-1 mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white/95 p-3 shadow-sm backdrop-blur">
          <StatusBadge status={p.status} live={meta?.isLive} />
          <span className="text-xs text-ink-3">{done}/{totalRequired} required · {dirty ? <b className="text-warn">unsaved changes</b> : meta ? `saved ${dateTime(meta.updatedAt)}` : 'new product'}</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button onClick={() => save('draft')} disabled={pending}>{savingAs === 'draft' ? 'Saving…' : p.status === 'published' ? 'Save changes' : 'Save draft'}</Button>
            {p.publishAt && new Date(p.publishAt) > new Date() && (
              <Button variant="gold" onClick={() => save('schedule')} disabled={pending || blockers.length > 0}>{savingAs === 'schedule' ? 'Scheduling…' : 'Schedule'}</Button>
            )}
            {p.status !== 'published' && (
              <Button variant="primary" onClick={() => save('publish')} disabled={pending || blockers.length > 0} title={blockers.length ? 'Complete the required items first' : ''}>{savingAs === 'publish' ? 'Publishing…' : 'Publish now'}</Button>
            )}
          </div>
        </div>

        {result?.ok && <p className="mb-4 rounded-lg bg-success-bg px-4 py-3 text-sm text-success">{result.ok}{warnings.length > 0 && ` (${warnings.map((w) => w.label).join(', ')} still missing)`}</p>}
        {result?.error && (
          <div className="mb-4 rounded-lg bg-danger-bg px-4 py-3 text-sm text-danger" role="alert">
            {result.error}
            {result.blockers && <ul className="mt-1 list-disc pl-5">{result.blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
            {Object.keys(errors).length > 0 && <ul className="mt-1 list-disc pl-5">{Object.entries(errors).map(([k, v]) => <li key={k}><b>{k}</b>: {v}</li>)}</ul>}
          </div>
        )}

        {/* completeness checklist */}
        <Card className="mb-4" title="Completeness checklist" actions={<Badge tone={blockers.length ? 'danger' : 'success'}>{blockers.length ? `${blockers.length} to go` : 'Ready to publish'}</Badge>}>
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {checklist.map((c) => (
              <li key={c.key}>
                <button type="button" onClick={() => setTab(TAB_OF_CHECK[c.key] ?? 'basic')} className="flex items-start gap-2 text-left hover:underline">
                  {c.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" /> : c.level === 'error' ? <CircleAlert size={16} className="mt-0.5 shrink-0 text-danger" /> : <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warn" />}
                  <span className={cx(!c.ok && c.level === 'error' && 'text-danger', !c.ok && c.level === 'warning' && 'text-warn')}>{c.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <div role="tablist" aria-label="Product sections" className="mb-4 flex flex-wrap gap-1 border-b border-line">
          {TABS.map(([k, label]) => {
            const bad = checklist.some((c) => !c.ok && c.level === 'error' && TAB_OF_CHECK[c.key] === k);
            return (
              <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)} className={cx('-mb-px border-b-2 px-3 py-2 text-sm', tab === k ? 'border-gold font-semibold text-ink' : 'border-transparent text-ink-2 hover:text-ink')}>
                {label}{bad && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-danger align-middle" aria-label="incomplete" />}
              </button>
            );
          })}
        </div>

        {tab === 'basic' && (
          <Card>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Product name" required error={err('title')} hint="3–80 characters" htmlFor="title">
                <Input id="title" value={p.title} maxLength={80} onChange={(e) => {
                  const title = e.target.value;
                  setP((x) => ({ ...x, title, slug: slugTouched ? x.slug : slugify(title) }));
                  setDirty(true);
                }} />
              </Field>
              <Field label="Subtitle" error={err('subtitle')} hint={(p.subtitle ?? '').split(/\s+/).filter(Boolean).length > 4 ? <span className="text-warn">Over 4 words — keep it to 2–4.</span> : '2–4 words, e.g. “French Lace • Non-Wired”'} htmlFor="subtitle">
                <Input id="subtitle" value={p.subtitle ?? ''} maxLength={60} onChange={(e) => set('subtitle', e.target.value)} />
              </Field>
              <Field label="Department" required htmlFor="dept">
                <Select id="dept" value={p.departmentId} onChange={(e) => { setP((x) => ({ ...x, departmentId: e.target.value, categoryId: '', garmentTypeId: null })); setDirty(true); }}>
                  {ctx.departments.map((d: any) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </Select>
              </Field>
              <Field label="Category" required htmlFor="cat">
                <Select id="cat" value={p.categoryId} onChange={async (e) => {
                  const cat = ctx.categories.find((c: any) => c.id === e.target.value) as any;
                  setP((x) => ({ ...x, categoryId: e.target.value, garmentTypeId: null, attributes: {}, returnRuleId: x.returnRuleId ?? cat?.defaultReturnRuleId ?? null, sizes: [], variants: [] }));
                  setDirty(true);
                  if (!p.id && cat) {
                    const code = await suggestStyleCodeAction(cat.id);
                    setP((x) => ({ ...x, styleCode: code }));
                  }
                }}>
                  <option value="">Choose…</option>
                  {deptCategories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </Select>
              </Field>
              <Field label="Garment type" required htmlFor="gt">
                <Select id="gt" value={p.garmentTypeId ?? ''} onChange={(e) => set('garmentTypeId', e.target.value || null)} disabled={!p.categoryId}>
                  <option value="">Choose…</option>
                  {garmentTypes.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                </Select>
              </Field>
              <Field label="Brand" required htmlFor="brand">
                <Select id="brand" value={p.brand} onChange={(e) => set('brand', e.target.value)}>
                  {[...new Set([p.brand, ...ctx.brands])].filter(Boolean).map((b) => <option key={b}>{b}</option>)}
                </Select>
              </Field>
              <Field label="Style code" required error={err('styleCode')} hint="Auto-suggested as SR-{CAT}-{NNN}; must be unique" htmlFor="style">
                <Input id="style" value={p.styleCode} onChange={(e) => set('styleCode', e.target.value.toUpperCase())} placeholder={`SR-${prefix}-001`} />
              </Field>
              <Field label="App id (slug)" required error={err('slug')} hint="Used in app links; don’t change after launch" htmlFor="slug">
                <Input id="slug" value={p.slug} onChange={(e) => { setSlugTouched(true); set('slug', slugify(e.target.value)); }} />
              </Field>
              <Field label="Search tags" hint="Press Enter after each tag"><ChipsInput value={p.searchTags} onChange={(v) => set('searchTags', v)} placeholder="silk, bridal…" maxLen={40} /></Field>
              <Field label="Related / matching-set products" hint="Shown as “Complete the set”">
                <RelatedPicker all={ctx.products as any[]} selfId={p.id} value={p.relatedIds} onChange={(v) => set('relatedIds', v)} />
              </Field>
            </div>
          </Card>
        )}

        {tab === 'details' && <DetailsTab p={p} set={set} err={err} pdp={ctx.pdp} />}

        {tab === 'price' && (
          <Card>
            {!canPrice && <p className="mb-4 rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn">Your role can view but not change prices.</p>}
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Selling price (₹)" required error={err('price')} htmlFor="price">
                <Input id="price" type="number" min={1} step={1} disabled={!canPrice} value={p.price || ''} onChange={(e) => set('price', Number(e.target.value))} />
              </Field>
              <Field label="MRP (₹)" required error={err('mrp') ?? (p.mrp && p.price && p.mrp < p.price ? 'MRP must be ≥ selling price' : undefined)} hint="Equal to price when there is no discount" htmlFor="mrp">
                <Input id="mrp" type="number" min={1} step={1} disabled={!canPrice} value={p.mrp || ''} onChange={(e) => set('mrp', Number(e.target.value))} />
              </Field>
              <Field label="Discount %" hint={`Auto: ${calcDiscountPercent(Number(p.price) || 0, Number(p.mrp) || 0)}% · override if needed`} htmlFor="disc">
                <div className="flex gap-2">
                  <Input id="disc" type="number" min={0} max={90} disabled={!canPrice} value={p.discountOverride ?? ''} placeholder="auto" onChange={(e) => set('discountOverride', e.target.value === '' ? null : Number(e.target.value))} />
                </div>
              </Field>
              <Field label="Badge text" hint="e.g. ATELIER SIGNATURE, 40% OFF, NEW IN" htmlFor="badge">
                <Input id="badge" value={p.badgeText ?? ''} maxLength={40} onChange={(e) => set('badgeText', e.target.value.toUpperCase())} />
              </Field>
              <Field label="Badge tone" htmlFor="tone">
                <Select id="tone" value={p.badgeTone ?? ''} onChange={(e) => set('badgeTone', (e.target.value || null) as any)}>
                  <option value="">None</option>
                  {BADGE_TONES.map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
              </Field>
              <div className="flex items-end">
                <div className="rounded-lg bg-ivory-warm p-3 text-sm">
                  <span className="font-semibold">{inr(p.price)}</span>
                  {p.mrp > p.price && <> <s className="text-ink-3">{inr(p.mrp)}</s> <span className="text-danger">{discount}% off</span></>}
                  {p.mrp > p.price && <div className="text-xs text-ink-3">Appears on the Offer screen.</div>}
                </div>
              </div>
            </div>
          </Card>
        )}

        {tab === 'variants' && (
          <div className="flex flex-col gap-4">
            <Card title="Colours" actions={<Button size="sm" onClick={() => setColors([...p.colors, { name: '', hex: '#1A1C1A', isDefault: p.colors.length === 0 }])}>Add colour</Button>}>
              {err('colors') && <p className="mb-2 text-sm text-danger">{err('colors')}</p>}
              <ul className="flex flex-col gap-2">
                {p.colors.map((c, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    <input type="color" aria-label="Pick colour" value={HEX_RE.test(c.hex) ? c.hex : '#000000'} onChange={(e) => setColors(p.colors.map((x, j) => (j === i ? { ...x, hex: e.target.value.toUpperCase() } : x)))} className="h-10 w-12 cursor-pointer" />
                    <Input aria-label="Hex" value={c.hex} onChange={(e) => setColors(p.colors.map((x, j) => (j === i ? { ...x, hex: e.target.value.toUpperCase() } : x)))} className={cx('w-28 font-mono', !HEX_RE.test(c.hex) && 'border-danger')} />
                    <Input aria-label="Colour name" placeholder="Colour name, e.g. Champagne" value={c.name} onChange={(e) => renameColor(i, e.target.value)} className="w-56" />
                    <label className="flex items-center gap-1 text-xs"><input type="radio" name="defaultColor" checked={c.isDefault} onChange={() => setColors(p.colors.map((x, j) => ({ ...x, isDefault: j === i })))} /> Default</label>
                    <Button size="sm" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => { const a = [...p.colors]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setColors(a); }}><ArrowLeft size={14} className="rotate-90" /></Button>
                    <Button size="sm" variant="ghost" aria-label="Move down" disabled={i === p.colors.length - 1} onClick={() => { const a = [...p.colors]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setColors(a); }}><ArrowRight size={14} className="rotate-90" /></Button>
                    <Button size="sm" variant="danger" disabled={p.colors.length === 1} onClick={() => setColors(p.colors.filter((_, j) => j !== i))}>Remove</Button>
                    {c.name && (() => {
                      const n = p.media.filter((m) => m.kind === 'image' && m.colorName === c.name).length;
                      return (
                        <button type="button" onClick={() => setTab('images')} className={cx('rounded-full px-2.5 py-1 text-xs', n ? 'bg-success-bg text-success' : 'bg-danger-bg text-danger')}>
                          {n ? `${n} photo${n > 1 ? 's' : ''} · edit` : 'No photos · add'}
                        </button>
                      );
                    })()}
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Sizes" actions={category?.sizeSystemLabel && <span className="text-xs text-ink-3">Size system: {category.sizeSystemLabel}</span>}>
              {!p.categoryId ? <p className="text-sm text-ink-3">Choose a category first.</p> : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {[...categorySizes, ...p.customSizes].map((s) => {
                      const on = p.sizes.includes(s);
                      return (
                        <span key={s} className={cx('inline-flex items-center overflow-hidden rounded-lg border text-sm', on ? 'border-obsidian' : 'border-line-strong')}>
                          <button type="button" onClick={() => setSizes(on ? p.sizes.filter((x) => x !== s) : [...p.sizes, s])} className={cx('px-3 py-1.5', on ? 'bg-obsidian text-white' : 'bg-white')}>{s}</button>
                          {on && (
                            <button type="button" title="Mark as popular size" aria-label={`Mark ${s} popular`} onClick={() => set('popularSize', p.popularSize === s ? null : s)} className={cx('border-l px-1.5 py-1.5', p.popularSize === s ? 'bg-gold text-white' : 'bg-white text-ink-3')}><Star size={12} /></button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <CustomSize onAdd={(s) => { if (!p.customSizes.includes(s) && !categorySizes.includes(s)) { setP((x) => ({ ...x, customSizes: [...x.customSizes, s] })); setDirty(true); } }} />
                    <span className="text-xs text-ink-3">★ = popular size (highlighted in the app)</span>
                  </div>
                </>
              )}
            </Card>
            <Card title="SKU & stock matrix" actions={
              <Button size="sm" onClick={() => { setP((x) => ({ ...x, variants: x.variants.map((v) => ({ ...v, sku: generateSku(prefix, x.title || 'Product', v.colorName, v.size) })) })); setDirty(true); }}>Regenerate SKUs</Button>
            }>
              {p.variants.length === 0 ? <p className="text-sm text-ink-3">Add colours and sizes to build the matrix.</p> : (
                <div className="overflow-x-auto">
                  <table className="text-sm">
                    <thead>
                      <tr>
                        <th className="p-2 text-left text-xs text-ink-3">Colour \ Size</th>
                        {p.sizes.map((s) => (
                          <th key={s} className="p-2 text-xs">
                            {s}
                            <BulkFill onFill={(n) => p.colors.forEach((c) => updateVariant(c.name, s, { stockQty: n }))} />
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {p.colors.filter((c) => c.name).map((c, i) => (
                        <tr key={`${c.name}-${i}`} className="border-t border-line">
                          <td className="p-2 align-top">
                            <div className="flex items-center gap-2 font-medium"><span className="h-3 w-3 rounded-full border" style={{ background: c.hex }} />{c.name}</div>
                            <BulkFill label="fill row" onFill={(n) => p.sizes.forEach((s) => updateVariant(c.name, s, { stockQty: n }))} />
                          </td>
                          {p.sizes.map((s) => {
                            const v = p.variants.find((x) => x.colorName === c.name && x.size === s);
                            if (!v) return <td key={s} />;
                            const low = v.stockQty > 0 && v.stockQty <= v.lowStockThreshold;
                            return (
                              <td key={s} className={cx('p-1.5 align-top', !v.isActive && 'opacity-50')}>
                                <div className={cx('flex w-40 flex-col gap-1 rounded-lg border p-1.5', v.stockQty === 0 ? 'border-danger/40 bg-danger-bg/40' : low ? 'border-warn/40 bg-warn-bg/50' : 'border-line')}>
                                  <input aria-label={`SKU ${c.name} ${s}`} value={v.sku} onChange={(e) => updateVariant(c.name, s, { sku: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })} className="w-full rounded border border-line bg-white px-1.5 py-1 font-mono text-[10px]" />
                                  <div className="flex items-center gap-1">
                                    <input aria-label={`Stock ${c.name} ${s}`} type="number" min={0} value={v.stockQty} onChange={(e) => updateVariant(c.name, s, { stockQty: Math.max(0, Number(e.target.value)) })} className="w-16 rounded border border-line bg-white px-1.5 py-1 text-xs tabular" />
                                    <label className="flex items-center gap-1 text-[10px] text-ink-3"><input type="checkbox" checked={v.isActive} onChange={(e) => updateVariant(c.name, s, { isActive: e.target.checked })} /> on</label>
                                  </div>
                                  {v.stockQty === 0 && <span className="text-[10px] text-danger">sold out</span>}
                                  {low && <span className="text-[10px] text-warn">low (≤{v.lowStockThreshold})</span>}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {err('variants') && <p className="mt-2 text-sm text-danger">{err('variants')}</p>}
            </Card>
          </div>
        )}

        {tab === 'images' && (
          <div className="flex flex-col gap-4">
            <div className="rounded-lg border border-gold/40 bg-gold-soft/30 p-3 text-sm text-ink-2">
              <b>Each colour has its own photo set.</b> When a shopper taps a colour in the app, the gallery switches to that colour’s photos.
              Upload a front photo plus any back, angle and detail shots for every colour. Try it in the preview on the right by tapping the colour dots.
              <div className="mt-1 text-xs text-ink-3">Any phone or camera photo (JPG, PNG, WebP, up to 40 MB). Photos are automatically turned upright, fitted to 4:5 portrait without cropping, resized and compressed. Up to {MAX_IMAGES_PER_GROUP} photos per colour; drag them into the order the app should swipe. Best results: 1200 px or more on the short side. Add colours first in “Colours, sizes & stock”.</div>
            </div>
            <ImageGroup
              title={`Main photo, used on product cards and listings${defaultColor?.name ? ` (default colour: ${defaultColor.name})` : ''}`}
              required
              missing={!p.media.some((m) => m.kind === 'image' && m.role === 'main')}
              items={p.media.map((m, i) => ({ m, i })).filter(({ m }) => m.kind === 'image' && m.role === 'main')}
              media={media}
              folder={`products/${p.slug || 'new'}`}
              single
              onAdd={(m) => {
                setP((x) => ({ ...x, media: x.media.filter((mm) => !(mm.kind === 'image' && mm.role === 'main')) }));
                addMedia(m, { colorName: defaultColor?.name || null, role: 'main' });
              }}
              onRemove={removeMedia}
            />
            {p.colors.filter((c) => c.name).map((c, i) => {
              const group = (m: Media) => m.kind === 'image' && m.colorName === c.name && m.role !== 'main';
              const hasFront = p.media.some((m) => m.kind === 'image' && m.colorName === c.name && (m.role === 'front' || m.role === 'main'));
              return (
                <ImageGroup
                  key={`${c.name}-${i}`}
                  title={<span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full border" style={{ background: c.hex }} /> Photos for {c.name}{c.isDefault && <span className="text-xs font-normal text-ink-3">(default colour, shown first)</span>}</span>}
                  required
                  missing={!hasFront}
                  missingText="Needs at least one front photo"
                  items={p.media.map((m, i) => ({ m, i })).filter(({ m }) => group(m))}
                  media={media}
                  folder={`products/${p.slug || 'new'}/${slugify(c.name)}`}
                  onAdd={(m) => addMedia(m, { colorName: c.name, role: p.media.some((x) => x.colorName === c.name && x.role === 'front') ? 'angle' : 'front' })}
                  onRemove={removeMedia}
                  onRole={(i, role) => patchMedia(i, { role })}
                  onMove={(i, d) => moveMedia(i, d, group)}
                  onReorder={reorderMedia}
                />
              );
            })}
            <ImageGroup
              title="Extra detail / back photos (all colours)"
              items={p.media.map((m, i) => ({ m, i })).filter(({ m }) => m.kind === 'image' && !m.colorName && m.role !== 'main')}
              media={media}
              folder={`products/${p.slug || 'new'}/detail`}
              onAdd={(m) => addMedia(m, { colorName: null, role: 'detail' })}
              onRemove={removeMedia}
              onRole={(i, role) => patchMedia(i, { role })}
              onMove={(i, d) => moveMedia(i, d, (m) => m.kind === 'image' && !m.colorName && m.role !== 'main')}
              onReorder={reorderMedia}
            />
          </div>
        )}

        {tab === 'video' && (
          <div className="flex flex-col gap-4">
            {!p.media.some((m) => m.kind === 'video') && <p className="rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn">No video yet. That’s fine: a video is recommended, not required to publish.</p>}
            <Card title="Main product video (showcase reel)">
              <VideoList
                items={p.media.map((m, i) => ({ m, i })).filter(({ m }) => m.kind === 'video' && !m.colorName)}
                media={media}
                onRemove={removeMedia}
                onPatch={patchMedia}
              />
              {!p.media.some((m) => m.kind === 'video' && !m.colorName) && (
                <DropZone accept="video/mp4,video/quicktime" multiple={false} folder={`products/${p.slug || 'new'}/video`} onUploaded={(m) => addMedia(m, { colorName: null, role: 'showcase' })}>
                  <span>Drop an MP4 / MOV (≤ 50 MB, ≤ 60 s recommended) or click to upload</span>
                </DropZone>
              )}
              <div className="mt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-2">Also show this video in</p>
                <div className="flex flex-wrap gap-4">
                  {(['home_featured', 'new_in', 'seasonal_offer'] as const).map((pl) => (
                    <label key={pl} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={p.videoPlacements.includes(pl)} onChange={(e) => set('videoPlacements', e.target.checked ? [...p.videoPlacements, pl] : p.videoPlacements.filter((x) => x !== pl))} />
                      {VIDEO_PLACEMENT_LABELS[pl]}
                    </label>
                  ))}
                </div>
              </div>
            </Card>
            <Card title="Colour fit / drape clips (optional)">
              <div className="flex flex-col gap-4">
                {p.colors.filter((c) => c.name).map((c, i) => (
                  <div key={`${c.name}-${i}`}>
                    <p className="mb-2 flex items-center gap-2 text-sm font-medium"><span className="h-3 w-3 rounded-full border" style={{ background: c.hex }} />{c.name}</p>
                    <VideoList items={p.media.map((m, i) => ({ m, i })).filter(({ m }) => m.kind === 'video' && m.colorName === c.name)} media={media} onRemove={removeMedia} onPatch={patchMedia} />
                    <DropZone compact accept="video/mp4,video/quicktime" folder={`products/${p.slug || 'new'}/${slugify(c.name)}/video`} onUploaded={(m) => addMedia(m, { colorName: c.name, role: 'fit' })}>
                      <span>Add a fit clip for {c.name}</span>
                    </DropZone>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {tab === 'specs' && (
          <Card>
            <div className="grid gap-4 md:grid-cols-2">
              {!p.categoryId && <p className="text-sm text-ink-3 md:col-span-2">Choose a category to see its fit attributes.</p>}
              {attrDefs.map((a) => (
                <Field key={a.id} label={a.label} required={a.required} htmlFor={`attr-${a.id}`}>
                  {a.inputType === 'select' ? (
                    <Select id={`attr-${a.id}`} value={(p.attributes[a.id] as string) ?? ''} onChange={(e) => set('attributes', { ...p.attributes, [a.id]: e.target.value })}>
                      <option value="">Choose…</option>
                      {a.options.map((o: string) => <option key={o}>{o}</option>)}
                    </Select>
                  ) : a.inputType === 'multiselect' ? (
                    <div className="flex flex-wrap gap-3">
                      {a.options.map((o: string) => {
                        const cur = (p.attributes[a.id] as string[]) ?? [];
                        return (
                          <label key={o} className="flex items-center gap-1.5 text-sm">
                            <input type="checkbox" checked={cur.includes(o)} onChange={(e) => set('attributes', { ...p.attributes, [a.id]: e.target.checked ? [...cur, o] : cur.filter((x) => x !== o) })} /> {o}
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <Input id={`attr-${a.id}`} type={a.inputType === 'number' ? 'number' : 'text'} value={(p.attributes[a.id] as string) ?? ''} onChange={(e) => set('attributes', { ...p.attributes, [a.id]: a.inputType === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value })} />
                  )}
                </Field>
              ))}
            </div>
          </Card>
        )}

        {tab === 'policy' && (
          <Card>
            <Field label="Return / hygiene rule" required htmlFor="rr" hint={category ? `Category default: ${(ctx.returnRules as any[]).find((r) => r.id === category.defaultReturnRuleId)?.label ?? 'none'}` : undefined}>
              <Select id="rr" value={p.returnRuleId ?? ''} onChange={(e) => set('returnRuleId', e.target.value || null)}>
                <option value="">Choose…</option>
                {(ctx.returnRules as any[]).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </Select>
            </Field>
            {p.returnRuleId && <p className="mt-3 rounded-lg bg-ivory-warm p-3 text-sm text-ink-2">Customers will see: “{(ctx.returnRules as any[]).find((r) => r.id === p.returnRuleId)?.customerText}”</p>}
          </Card>
        )}

        {tab === 'visibility' && (
          <div className="flex flex-col gap-4">
            <Card title="Flags">
              <div className="grid gap-3 sm:grid-cols-3">
                <Toggle checked={p.isActive} onChange={(v) => set('isActive', v)} label="Active (visible when published)" />
                <Toggle checked={p.isNew} onChange={(v) => set('isNew', v)} label="New In" />
                <Toggle checked={p.isFeatured} onChange={(v) => set('isFeatured', v)} label="Featured" />
                <Toggle checked={p.isBestseller} onChange={(v) => set('isBestseller', v)} label="Best Seller" />
                <Toggle checked={p.isOffer} onChange={(v) => set('isOffer', v)} label="Offer (show on Offer screen)" />
              </div>
            </Card>
            <Card title="Publishing">
              <div className="grid gap-4 md:grid-cols-4">
                <Field label="Status" htmlFor="status" hint="“Publish now” and “Schedule” buttons set this too">
                  <Select id="status" value={p.status} onChange={(e) => set('status', e.target.value as any)}>
                    <option value="draft">Draft</option><option value="published">Published</option><option value="scheduled">Scheduled</option><option value="archived">Archived</option>
                  </Select>
                </Field>
                <Field label="Publish at (IST)" htmlFor="pub" error={err('publishAt')}>
                  <Input id="pub" type="datetime-local" value={toLocalInput(p.publishAt)} onChange={(e) => set('publishAt', fromLocalInput(e.target.value))} />
                </Field>
                <Field label="Unpublish at (optional)" htmlFor="unpub" error={err('unpublishAt')}>
                  <Input id="unpub" type="datetime-local" value={toLocalInput(p.unpublishAt)} onChange={(e) => set('unpublishAt', fromLocalInput(e.target.value))} />
                </Field>
                <Field label="Sort weight" htmlFor="sw" hint="Higher shows first">
                  <Input id="sw" type="number" value={p.sortWeight} onChange={(e) => set('sortWeight', Number(e.target.value))} />
                </Field>
              </div>
            </Card>
            <Card title="Send customer notification?">
              {meta?.notificationStatus === 'sent' ? <p className="text-sm text-ink-2">A notification for this product was already sent.</p> : (
                <>
                  <div className="flex gap-6 text-sm">
                    <label className="flex items-center gap-2"><input type="radio" checked={p.notification.send} onChange={() => set('notification', { ...p.notification, send: true, title: p.notification.title || `New In: ${p.title}` })} /> Yes, notify customers</label>
                    <label className="flex items-center gap-2"><input type="radio" checked={!p.notification.send} onChange={() => set('notification', { ...p.notification, send: false })} /> No, add silently</label>
                  </div>
                  {p.notification.send && (
                    <div className="mt-4 grid gap-4 md:grid-cols-2">
                      <Field label="Title"><Input value={p.notification.title} maxLength={80} placeholder={`New In: ${p.title}`} onChange={(e) => set('notification', { ...p.notification, title: e.target.value })} /></Field>
                      <Field label="Audience">
                        <Select value={p.notification.audience} onChange={(e) => set('notification', { ...p.notification, audience: e.target.value as any })}>
                          <option value="all">All shoppers</option><option value="women">Women shoppers</option><option value="men">Men shoppers</option><option value="kids">Kids shoppers</option>
                        </Select>
                      </Field>
                      <Field className="md:col-span-2" label="Message"><Textarea rows={2} value={p.notification.body} maxLength={240} placeholder={p.subtitle ?? ''} onChange={(e) => set('notification', { ...p.notification, body: e.target.value })} /></Field>
                      <Field label="When">
                        <Select value={p.notification.when} onChange={(e) => set('notification', { ...p.notification, when: e.target.value as any })}>
                          <option value="publish">When the product goes live</option><option value="now">Now (if already live)</option>
                        </Select>
                      </Field>
                    </div>
                  )}
                </>
              )}
            </Card>
          </div>
        )}
      </div>

      <aside className="xl:sticky xl:top-20 xl:self-start">
        <PhonePreview p={p} media={media} rules={ctx.returnRules as any[]} rating={meta?.ratingAvg ?? 0} reviews={meta?.reviewCount ?? 0} pdp={ctx.pdp} />
      </aside>
    </div>
  );
}

function CustomSize({ onAdd }: { onAdd: (s: string) => void }) {
  const [v, setV] = useState('');
  return (
    <span className="flex items-center gap-1">
      <Input value={v} onChange={(e) => setV(e.target.value.toUpperCase())} placeholder="Custom size" className="h-8 w-28 text-xs" />
      <Button size="sm" onClick={() => { if (v.trim()) { onAdd(v.trim()); setV(''); } }}>Add custom size</Button>
    </span>
  );
}

function BulkFill({ onFill, label = 'fill' }: { onFill: (n: number) => void; label?: string }) {
  return (
    <button type="button" className="mt-1 block text-[10px] font-normal text-gold hover:underline" onClick={() => {
      const n = Number(window.prompt('Stock quantity for all cells', '10'));
      if (Number.isFinite(n) && n >= 0) onFill(Math.floor(n));
    }}>{label}</button>
  );
}

function RelatedPicker({ all, selfId, value, onChange }: { all: { id: string; title: string; styleCode: string }[]; selfId?: string; value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState('');
  const matches = q.length < 2 ? [] : all.filter((x) => x.id !== selfId && !value.includes(x.id) && (x.title.toLowerCase().includes(q.toLowerCase()) || x.styleCode.toLowerCase().includes(q.toLowerCase()))).slice(0, 8);
  return (
    <div>
      <div className="mb-1 flex flex-wrap gap-1">
        {value.map((id) => {
          const x = all.find((a) => a.id === id);
          return <span key={id} className="inline-flex items-center gap-1 rounded-full bg-sand px-2.5 py-0.5 text-xs">{x?.title ?? id}<button type="button" onClick={() => onChange(value.filter((v) => v !== id))} className="text-ink-3 hover:text-danger" aria-label="Remove">✕</button></span>;
        })}
      </div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products to link…" />
      {matches.length > 0 && (
        <ul className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-line bg-white text-sm shadow">
          {matches.map((m) => <li key={m.id}><button type="button" className="w-full px-3 py-1.5 text-left hover:bg-sand" onClick={() => { onChange([...value, m.id]); setQ(''); }}>{m.title} <span className="text-xs text-ink-3">{m.styleCode}</span></button></li>)}
        </ul>
      )}
    </div>
  );
}

function ImageGroup({ title, items, media, folder, onAdd, onRemove, onRole, onMove, onReorder, single, required, missing, missingText }: {
  title: React.ReactNode; items: { m: Media; i: number }[]; media: Record<string, EditorMedia>; folder: string;
  onAdd: (m: EditorMedia) => void; onRemove: (i: number) => void; onRole?: (i: number, role: Media['role']) => void; onMove?: (i: number, d: -1 | 1) => void;
  /** Drag-and-drop: move the photo at global index `from` to the position of the photo at global index `to`. */
  onReorder?: (from: number, to: number) => void;
  single?: boolean; required?: boolean; missing?: boolean; missingText?: string;
}) {
  const [picker, setPicker] = useState(false);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const free = single ? 1 : Math.max(0, MAX_IMAGES_PER_GROUP - items.length);
  const counter = !single && <span className={cx('text-xs font-normal', free === 0 ? 'text-warn' : 'text-ink-3')}>{items.length}/{MAX_IMAGES_PER_GROUP} photos</span>;
  return (
    <Card
      title={<span className="flex flex-wrap items-center gap-2">{title}{counter}{required && missing && <Badge tone="danger">{missingText ?? 'Required'}</Badge>}</span>}
      actions={<Button size="sm" variant="ghost" disabled={free === 0} onClick={() => setPicker(true)}>Pick from library / URL</Button>}
    >
      {!single && items.length > 1 && <p className="mb-2 text-[11px] text-ink-3">Drag photos to change the order. The app shows them in this order when the shopper swipes.</p>}
      <div className="flex flex-wrap gap-3">
        {items.map(({ m, i }, pos) => (
          <div
            key={`${m.mediaId}-${i}`}
            className={cx('w-28 rounded-lg transition', dragOver === i && dragFrom !== i && 'ring-2 ring-gold ring-offset-2', dragFrom === i && 'opacity-40')}
            draggable={!!onReorder}
            onDragStart={(e) => { setDragFrom(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
            onDragOver={(e) => { if (dragFrom !== null) { e.preventDefault(); setDragOver(i); } }}
            onDragLeave={() => setDragOver((x) => (x === i ? null : x))}
            onDrop={(e) => { if (dragFrom === null) return; e.preventDefault(); if (dragFrom !== i) onReorder?.(dragFrom, i); setDragFrom(null); setDragOver(null); }}
            onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
          >
            <MediaThumb
              m={media[m.mediaId]}
              className={cx('aspect-[4/5] w-28', onReorder && 'cursor-grab')}
              onRemove={() => onRemove(i)}
              badge={!single && <span className="absolute bottom-1 left-1 rounded bg-obsidian/75 px-1 text-[9px] font-bold text-white">{pos + 1}</span>}
            />
            {onRole && (
              <select aria-label="Photo role" value={m.role} onChange={(e) => onRole(i, e.target.value as Media['role'])} className="mt-1 w-full rounded border border-line bg-white px-1 py-0.5 text-[11px]">
                {MEDIA_ROLES.filter((r) => r !== 'main' && r !== 'showcase').map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            )}
            {onMove && (
              <div className="mt-0.5 flex justify-between">
                <button type="button" aria-label="Move left" onClick={() => onMove(i, -1)} className="text-ink-3 hover:text-ink"><ArrowLeft size={12} /></button>
                <button type="button" aria-label="Move right" onClick={() => onMove(i, 1)} className="text-ink-3 hover:text-ink"><ArrowRight size={12} /></button>
              </div>
            )}
          </div>
        ))}
        {!single && free > 0 && (
          <div className="w-40">
            <DropZone accept="image/*" multiple folder={folder} onUploaded={onAdd} compact maxFiles={free}>
              <span>Drop up to {free} photo{free === 1 ? '' : 's'} or click<br /><span className="text-[10px]">auto-fitted to 4:5 &amp; compressed</span></span>
            </DropZone>
          </div>
        )}
        {single && (
          <div className="w-40">
            <DropZone accept="image/*" multiple={false} folder={folder} onUploaded={onAdd} compact>
              <span>{items.length ? 'Replace main photo' : 'Upload main photo'}</span>
            </DropZone>
          </div>
        )}
      </div>
      <MediaPicker open={picker} onClose={() => setPicker(false)} kind="image" onPick={(m) => { if (free > 0) onAdd(m); }} />
    </Card>
  );
}

function VideoList({ items, media, onRemove, onPatch }: { items: { m: Media; i: number }[]; media: Record<string, EditorMedia>; onRemove: (i: number) => void; onPatch: (i: number, p: Partial<Media>) => void }) {
  if (!items.length) return null;
  return (
    <ul className="mb-3 flex flex-col gap-3">
      {items.map(({ m, i }) => {
        const info = media[m.mediaId];
        return (
          <li key={i} className="flex flex-wrap items-start gap-4 rounded-lg border border-line p-3">
            <MediaThumb m={info} className="aspect-[9/16] w-24" onRemove={() => onRemove(i)} />
            <div className="flex flex-col gap-2 text-sm">
              <div className="text-xs text-ink-3">{info?.durationSec ? `${Math.round(info.durationSec)} s` : ''} · {info?.aspectRatio ?? 'ratio n/a'} {info?.durationSec && info.durationSec > 60 ? <span className="text-warn">· longer than 60 s</span> : null}</div>
              <Toggle checked={m.autoplayMuted} onChange={(v) => onPatch(i, { autoplayMuted: v })} label="Autoplay muted" />
              <Toggle checked={m.loop} onChange={(v) => onPatch(i, { loop: v })} label="Loop" />
              {info && <a href={info.url} target="_blank" rel="noreferrer" className="text-xs text-gold hover:underline">Open video</a>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Live mobile preview: product card + product page, as the app will render them. */
function PhonePreview({ p, media, rules, rating, reviews, pdp }: { p: ProductInput; media: Record<string, EditorMedia>; rules: any[]; rating: number; reviews: number; pdp: Pdp }) {
  const [view, setView] = useState<'card' | 'page'>('page');
  const [color, setColor] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [thumb, setThumb] = useState(0);
  const [open, setOpen] = useState<number | null>(0);
  const activeColor = color && p.colors.some((c) => c.name === color) ? color : (p.colors.find((c) => c.isDefault) ?? p.colors[0])?.name;
  const imgs = p.media.filter((m) => m.kind === 'image');
  const main = imgs.find((m) => m.role === 'main') ?? imgs[0];
  const colorImgs = imgs.filter((m) => m.colorName === activeColor);
  const gallery = colorImgs.length ? colorImgs : main ? [main] : [];
  const hero = gallery[thumb] ? media[gallery[thumb].mediaId] : gallery[0] ? media[gallery[0].mediaId] : undefined;
  const specs = [
    { title: pdp.titleDescription, body: p.description, bullets: p.highlights.filter(Boolean) },
    { title: pdp.titleFabric, body: [p.fabricType && `Fabric: ${p.fabricType}`, p.compositionCare, p.fabricStory].filter(Boolean).join('\n'), bullets: [] },
    { title: pdp.titleCare, body: p.careRituals, bullets: [] },
    { title: pdp.titleDelivery, body: p.deliveryNote || pdp.defaultDeliveryNote, bullets: [] },
    ...p.extraSections.filter((x) => x.title).map((x) => ({ title: x.title, body: x.body, bullets: [] })),
  ];
  const fit = (p.fitNote || pdp.defaultFitNote).replaceAll('{size}', size ?? p.popularSize ?? p.sizes[0] ?? '');
  const discount = p.discountOverride ?? calcDiscountPercent(p.price || 0, p.mrp || 0);
  const tone: Record<string, string> = { dark: 'bg-obsidian text-white', crimson: 'bg-danger text-white', gold: 'bg-gold text-white', sand: 'bg-sand text-ink' };
  const rule = rules.find((r) => r.id === p.returnRuleId);
  const soldOut = (s: string) => {
    const v = p.variants.find((x) => x.colorName === activeColor && x.size === s);
    return !v || !v.isActive || v.stockQty === 0;
  };
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">App preview</p>
        <div className="flex gap-1 text-xs">
          <button type="button" onClick={() => setView('card')} className={cx('rounded px-2 py-1', view === 'card' ? 'bg-obsidian text-white' : 'bg-sand')}>Card</button>
          <button type="button" onClick={() => setView('page')} className={cx('rounded px-2 py-1', view === 'page' ? 'bg-obsidian text-white' : 'bg-sand')}>Product page</button>
        </div>
      </div>
      <div className="mx-auto w-[320px] rounded-[38px] border-[10px] border-obsidian bg-[#FBF9F5] shadow-xl">
        <div className="h-[600px] overflow-y-auto rounded-[28px]">
          {view === 'card' ? (
            <div className="p-4">
              <div className="w-[150px] overflow-hidden rounded-xl bg-white shadow-sm">
                <div className="relative aspect-[4/5] bg-sand">
                  {main && media[main.mediaId] && <img src={media[main.mediaId].thumbUrl.replace('width=200', 'width=600')} alt="" className="h-full w-full object-cover" />}
                  {p.badgeText && <span className={cx('absolute top-2 left-2 rounded px-1.5 py-0.5 text-[8px] font-bold tracking-wide', tone[p.badgeTone ?? 'dark'])}>{p.badgeText}</span>}
                </div>
                <div className="p-2">
                  <p className="text-[8px] font-semibold tracking-widest text-ink-3 uppercase">{p.brand}</p>
                  <p className="line-clamp-2 font-serif text-[12px] leading-tight">{p.title || 'Product name'}</p>
                  <p className="mt-1 text-[11px]"><b>{inr(p.price)}</b> {p.mrp > p.price && <><s className="text-ink-3">{inr(p.mrp)}</s> <span className="text-danger">{discount}%</span></>}</p>
                  <div className="mt-1 flex gap-1">{p.colors.map((c, i) => <span key={`${c.name}-${i}`} className="h-2.5 w-2.5 rounded-full border" style={{ background: c.hex }} />)}</div>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="relative aspect-[4/5] bg-sand">
                {hero && <img src={hero.url} alt="" className="h-full w-full object-cover" />}
                {!hero && <div className="grid h-full place-items-center text-xs text-ink-3">No photo for {activeColor || 'this colour'}</div>}
                {p.badgeText && <span className={cx('absolute top-3 left-3 rounded px-2 py-0.5 text-[9px] font-bold tracking-wide', tone[p.badgeTone ?? 'dark'])}>{p.badgeText}</span>}
              </div>
              {gallery.length > 1 && <div className="flex gap-1 overflow-x-auto p-2">{gallery.map((g, i) => media[g.mediaId] && <button key={i} type="button" onClick={() => setThumb(i)}><img src={media[g.mediaId].thumbUrl} alt="" className={cx('h-12 w-10 rounded object-cover', i === thumb && 'ring-2 ring-gold')} /></button>)}</div>}
              <div className="p-4">
                <p className="text-[9px] font-semibold tracking-widest text-ink-3 uppercase">{p.brand}</p>
                <h3 className="font-serif text-lg leading-tight">{p.title || 'Product name'}</h3>
                {p.subtitle && <p className="text-xs text-ink-2">{p.subtitle}</p>}
                <p className="mt-1 text-[11px] text-ink-3">★ {rating ? rating.toFixed(1) : '—'} ({reviews})</p>
                <p className="mt-2 text-base"><b>{inr(p.price)}</b> {p.mrp > p.price && <><s className="text-sm text-ink-3">{inr(p.mrp)}</s> <span className="text-sm text-danger">{discount}% OFF</span></>}</p>
                <p className="mt-3 text-[10px] font-semibold tracking-wide text-ink-3 uppercase">Colour: {activeColor}</p>
                <div className="mt-1 flex gap-2">{p.colors.filter((c) => c.name).map((c, i) => <button key={`${c.name}-${i}`} type="button" title={c.name} onClick={() => { setColor(c.name); setThumb(0); }} className={cx('h-6 w-6 rounded-full border-2', c.name === activeColor ? 'border-gold' : 'border-white ring-1 ring-line')} style={{ background: c.hex }} />)}</div>
                <p className="mt-3 text-[10px] font-semibold tracking-wide text-ink-3 uppercase">Size</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {p.sizes.map((s) => (
                    <button key={s} type="button" disabled={soldOut(s)} onClick={() => setSize(s)} className={cx('relative rounded-md border px-2 py-1 text-[11px]', size === s ? 'border-obsidian bg-obsidian text-white' : 'border-line-strong bg-white', soldOut(s) && 'text-ink-3 line-through opacity-50')}>
                      {s}{p.popularSize === s && <span className="absolute -top-1.5 -right-1.5 rounded bg-gold px-0.5 text-[7px] text-white">POP</span>}
                    </button>
                  ))}
                </div>
                {(() => {
                  const v = size && p.variants.find((x) => x.colorName === activeColor && x.size === size);
                  return v && v.stockQty > 0 && v.stockQty <= v.lowStockThreshold ? <p className="mt-1 text-[11px] text-danger">Only {v.stockQty} left</p> : null;
                })()}
                {p.sizes.length > 0 && fit && <p className="mt-3 rounded-md bg-gold-soft/40 p-2 text-[10px] text-ink-2"><b>Fit Intelligence:</b> {fit}</p>}
                <p className="mt-4 text-[9px] font-semibold tracking-widest text-ink-3 uppercase">Atelier specifications</p>
                <div className="mt-1 flex flex-col gap-1.5">
                  {specs.map((x, i) => (
                    <div key={i} className="rounded-lg bg-white p-2.5 shadow-sm">
                      <button type="button" onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between text-left text-[12px]">
                        {x.title}<span className="text-ink-3">{open === i ? '⌃' : '⌄'}</span>
                      </button>
                      {open === i && (
                        <div className="mt-1.5 text-[10.5px] leading-relaxed whitespace-pre-line text-ink-2">
                          {x.body || <span className="text-danger">Empty: fill this in “Product page text”.</span>}
                          {x.bullets.length > 0 && <ul className="mt-1.5">{x.bullets.map((b) => <li key={b}>• {b}</li>)}</ul>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {rule && <p className="mt-3 rounded-md bg-sand p-2 text-[10px] text-ink-2">{rule.customerText}</p>}
                {p.media.some((m) => m.kind === 'video') && <p className="mt-3 text-[10px] text-gold">▶ Product video available</p>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

type Pdp = Ctx['pdp'];

/** Every text block on the app's product page, in the same order and with the same headings as the app. */
function DetailsTab({ p, set, err, pdp }: {
  p: ProductInput; set: <K extends keyof ProductInput>(k: K, v: ProductInput[K]) => void; err: (k: string) => string | undefined; pdp: Pdp;
}) {
  const bullets = p.highlights.length ? p.highlights : [''];
  const setBullet = (i: number, v: string) => set('highlights', bullets.map((b, j) => (j === i ? v : b)));
  const sectionErr = (i: number) => err(`extraSections.${i}.title`) ?? err(`extraSections.${i}.body`);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-ink-3">
        These fill the <b>Atelier Specifications</b> sections customers open on the product page. Headings are shared by all products and can be renamed in Settings.
      </p>

      <Card title={<span>1 · {pdp.titleDescription}</span>}>
        <div className="grid gap-4">
          <Field label="Description / design notes" required error={err('description')} hint={`${p.description.trim().length}/2000 · at least 30 characters`} htmlFor="desc">
            <Textarea id="desc" rows={5} value={p.description} maxLength={2000} placeholder="Handcrafted in limited numbered runs with delicate French Chantilly scallops and pure Grade 6A Mulberry silk lining…" onChange={(e) => set('description', e.target.value)} />
          </Field>
          <Field label="Bullet points (shown under the description)" error={err('highlights')} hint="Up to 8, each ≤ 60 characters. e.g. Hand-loomed Calais Lace">
            <ul className="flex flex-col gap-2">
              {bullets.map((b, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="text-ink-3">•</span>
                  <Input aria-label={`Bullet ${i + 1}`} value={b} maxLength={60} placeholder={['Hand-loomed Calais Lace', '22-Momme Mulberry Silk', 'Hypoallergenic Wire'][i] ?? 'Another point'} onChange={(e) => setBullet(i, e.target.value)} />
                  <Button size="sm" variant="ghost" aria-label="Remove bullet" disabled={bullets.length === 1 && !b} onClick={() => set('highlights', bullets.length === 1 ? [''] : bullets.filter((_, j) => j !== i))}>✕</Button>
                </li>
              ))}
            </ul>
            {bullets.length < 8 && <Button size="sm" className="mt-2" onClick={() => set('highlights', [...bullets, ''])}>Add bullet point</Button>}
          </Field>
        </div>
      </Card>

      <Card title={<span>2 · {pdp.titleFabric}</span>}>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Fabric type" required htmlFor="fabric" hint="Short, shown on cards and filters. e.g. 22-Momme Mulberry Silk / French Lace">
            <Input id="fabric" value={p.fabricType} maxLength={120} onChange={(e) => set('fabricType', e.target.value)} />
          </Field>
          <Field label="Material composition" required htmlFor="care" hint="e.g. 78% Mulberry Silk, 22% French Lace">
            <Input id="care" value={p.compositionCare} maxLength={400} onChange={(e) => set('compositionCare', e.target.value)} />
          </Field>
          <Field className="md:col-span-2" label="Fabric, traceability & craft text" error={err('fabricStory')} hint={`${p.fabricStory.length}/1500 · where it is made, certifications, hardware, construction`} htmlFor="fabricStory">
            <Textarea id="fabricStory" rows={4} value={p.fabricStory} maxLength={1500} placeholder="Woven in Como and Lyon under OEKO-TEX 100 standards. Hypoallergenic brushed-gold hardware with triple-hook plush back closure." onChange={(e) => set('fabricStory', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card title={<span>3 · {pdp.titleCare}</span>}>
        <Field label="Care instructions" error={err('careRituals')} hint={`${p.careRituals.length}/1500 · one instruction per line shows as a list`} htmlFor="careRituals">
          <Textarea id="careRituals" rows={4} value={p.careRituals} maxLength={1500} placeholder="Hand wash in cold water using silk-safe pH-neutral cleanser. Dry flat away from direct sunlight; never wring delicate Chantilly lace." onChange={(e) => set('careRituals', e.target.value)} />
        </Field>
      </Card>

      <Card title={<span>4 · {pdp.titleDelivery}</span>}>
        <Field label="Delivery & fitting text" error={err('deliveryNote')} hint="Leave empty to use the store default (Settings). Fill in only if this product is different." htmlFor="deliveryNote">
          <Textarea id="deliveryNote" rows={3} value={p.deliveryNote} maxLength={800} placeholder={pdp.defaultDeliveryNote} onChange={(e) => set('deliveryNote', e.target.value)} />
        </Field>
      </Card>

      <Card title="Extra sections (optional)" actions={p.extraSections.length < 6 && <Button size="sm" onClick={() => set('extraSections', [...p.extraSections, { title: '', body: '' }])}>Add section</Button>}>
        {p.extraSections.length === 0 && <p className="text-sm text-ink-3">Add more expandable sections, e.g. “Sizing & Fit Notes” or “Gift Packaging”.</p>}
        <ul className="flex flex-col gap-3">
          {p.extraSections.map((x, i) => (
            <li key={i} className="grid gap-2 rounded-lg border border-line p-3">
              <div className="flex gap-2">
                <Input aria-label={`Section ${i + 1} title`} value={x.title} maxLength={80} placeholder="Section heading" onChange={(e) => set('extraSections', p.extraSections.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} />
                <Button size="sm" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => { const a = [...p.extraSections]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; set('extraSections', a); }}><ArrowLeft size={14} className="rotate-90" /></Button>
                <Button size="sm" variant="danger" onClick={() => set('extraSections', p.extraSections.filter((_, j) => j !== i))}>Remove</Button>
              </div>
              <Textarea aria-label={`Section ${i + 1} text`} rows={3} value={x.body} maxLength={1500} placeholder="Section text" onChange={(e) => set('extraSections', p.extraSections.map((y, j) => (j === i ? { ...y, body: e.target.value } : y)))} />
              {sectionErr(i) && <p className="text-xs text-danger">{sectionErr(i)}</p>}
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Fit & recommendation">
        <div className="grid gap-4 md:grid-cols-3">
          <Field className="md:col-span-2" label="Fit Intelligence note" error={err('fitNote')} hint="Shown under the sizes. {size} is replaced by the size the shopper picked. Empty = store default." htmlFor="fitNote">
            <Textarea id="fitNote" rows={2} value={p.fitNote} maxLength={300} placeholder={pdp.defaultFitNote} onChange={(e) => set('fitNote', e.target.value)} />
          </Field>
          <Field label="% Recommend" hint="Used until approved reviews exist; then calculated from reviews" htmlFor="rec" error={err('recommendPercent')}>
            <Input id="rec" type="number" min={0} max={100} value={p.recommendPercent ?? ''} placeholder="e.g. 96" onChange={(e) => set('recommendPercent', e.target.value === '' ? null : Math.max(0, Math.min(100, Number(e.target.value))))} />
          </Field>
          <Field label="Starting rating (★)" hint="Rating from before the admin panel. New approved reviews are averaged in." htmlFor="baseRating" error={err('baseRating')}>
            <Input id="baseRating" type="number" min={0} max={5} step={0.1} value={p.baseRating || ''} placeholder="e.g. 4.9" onChange={(e) => set('baseRating', Number(e.target.value) || 0)} />
          </Field>
          <Field label="Starting review count" hint="e.g. 184. The app shows this plus approved reviews." htmlFor="baseCount" error={err('baseReviewCount')}>
            <Input id="baseCount" type="number" min={0} value={p.baseReviewCount || ''} placeholder="0" onChange={(e) => set('baseReviewCount', Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
          </Field>
        </div>
      </Card>
    </div>
  );
}
