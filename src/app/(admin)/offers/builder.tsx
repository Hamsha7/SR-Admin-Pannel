'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, Input, Select, Table, Td, Th } from '@/components/ui';
import { inr } from '@/lib/format';
import { runSafely } from '@/components/client';
import { previewOfferAction, saveOfferAction } from './actions';

const EMPTY = { name: '', scope: 'category', scopeIds: [] as string[], discountType: 'percent', discountPercent: 20, flatAmount: '', badgeText: '', startsAt: '', endsAt: '' };

export function OfferBuilder({ options }: { options: Record<'product' | 'category' | 'department', { id: string; label: string; styleCode?: string }[]> }) {
  const [f, setF] = useState<Record<string, any>>(EMPTY);
  const [preview, setPreview] = useState<any[] | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null);
  const [q, setQ] = useState('');
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: string, v: any) => { setF((x) => ({ ...x, [k]: v })); setPreview(null); };
  const list = f.scope === 'all' ? [] : options[f.scope as 'product'].filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()) || o.styleCode?.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Offer name" required className="sm:col-span-2"><Input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Winter Silk Event" /></Field>
        <Field label="Applies to">
          <Select value={f.scope} onChange={(e) => { setF((x) => ({ ...x, scope: e.target.value, scopeIds: [] })); setQ(''); setPreview(null); }}>
            <option value="product">Products</option><option value="category">Categories</option><option value="department">Departments</option><option value="all">Whole catalog</option>
          </Select>
        </Field>
        <Field label="Discount">
          <div className="flex gap-2">
            <Select value={f.discountType} onChange={(e) => set('discountType', e.target.value)} className="w-24"><option value="percent">%</option><option value="flat">₹</option></Select>
            {f.discountType === 'percent'
              ? <Input type="number" min={1} max={90} value={f.discountPercent} onChange={(e) => set('discountPercent', e.target.value)} />
              : <Input type="number" min={1} value={f.flatAmount} onChange={(e) => set('flatAmount', e.target.value)} />}
          </div>
        </Field>
        <Field label="Badge text (optional)"><Input value={f.badgeText} onChange={(e) => set('badgeText', e.target.value.toUpperCase())} placeholder="40% OFF" /></Field>
        <div />
        <Field label="Starts (IST)"><Input type="datetime-local" value={f.startsAt} onChange={(e) => set('startsAt', e.target.value)} /></Field>
        <Field label="Ends (IST)"><Input type="datetime-local" value={f.endsAt} onChange={(e) => set('endsAt', e.target.value)} /></Field>
      </div>
      <div>
        {f.scope !== 'all' && (
          <Field label={`Choose ${f.scope === 'product' ? 'products' : f.scope === 'category' ? 'categories' : 'departments'} (${f.scopeIds.length} selected)`}>
            {f.scope === 'product' && <Input placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} />}
            <div className="max-h-56 overflow-y-auto rounded-lg border border-line p-2">
              {list.map((o) => (
                <label key={o.id} className="flex items-center gap-2 py-0.5 text-sm">
                  <input type="checkbox" checked={f.scopeIds.includes(o.id)} onChange={(e) => set('scopeIds', e.target.checked ? [...f.scopeIds, o.id] : f.scopeIds.filter((x: string) => x !== o.id))} />
                  {o.label} {o.styleCode && <span className="text-xs text-ink-3">{o.styleCode}</span>}
                </label>
              ))}
            </div>
          </Field>
        )}
        <div className="mt-3 flex gap-2">
          <Button disabled={pending} onClick={() => start(async () => { const r = await runSafely(() => previewOfferAction(f)); if (r.error || !('rows' in r)) setMsg({ error: r.error ?? 'Could not build the preview.' }); else { setMsg(null); setPreview(r.rows ?? []); } })}>{pending ? 'Working…' : 'Preview affected products'}</Button>
          <Button variant="primary" disabled={pending} onClick={() => start(async () => { const r = await runSafely(() => saveOfferAction(null, f)); if (r.error) setMsg({ error: r.error }); else { setF(EMPTY); setPreview(null); setQ(''); setMsg({ ok: `“${f.name}” saved as a draft. Press “Apply now” in the list below to change prices.` }); router.refresh(); } })}>Save offer</Button>
        </div>
        {msg?.error && <p className="mt-2 text-sm text-danger">{msg.error}</p>}
        {msg?.ok && <p className="mt-2 text-sm text-success">{msg.ok}</p>}
      </div>
      {preview && (
        <div className="lg:col-span-2">
          <p className="mb-2 text-sm text-ink-2">{preview.length} products would change:</p>
          <Table>
            <thead><tr><Th>Product</Th><Th className="text-right">MRP</Th><Th className="text-right">Current price</Th><Th className="text-right">Offer price</Th></tr></thead>
            <tbody>{preview.slice(0, 50).map((r) => <tr key={r.id}><Td>{r.title} <span className="text-xs text-ink-3">{r.styleCode}</span></Td><Td className="text-right tabular">{inr(r.mrp)}</Td><Td className="text-right tabular">{inr(r.price)}</Td><Td className="text-right font-semibold tabular">{inr(r.newPrice)}</Td></tr>)}</tbody>
          </Table>
          {preview.length > 50 && <p className="mt-1 text-xs text-ink-3">…and {preview.length - 50} more</p>}
        </div>
      )}
    </div>
  );
}
