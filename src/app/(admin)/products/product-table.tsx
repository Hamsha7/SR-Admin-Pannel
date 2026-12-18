'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Badge, Button, Empty, Input, Select, StatusBadge, Swatch, Table, Td, Th, cx } from '@/components/ui';
import { Modal, runSafely } from '@/components/client';
import { inr, dateTime } from '@/lib/format';
import { Pencil, Copy, Trash2 } from 'lucide-react';
import { bulkAction, deleteProductsAction } from './actions';

export function ProductTable({ rows, canPrice, canWrite }: { rows: any[]; canPrice: boolean; canWrite: boolean }) {
  const [sel, setSel] = useState<string[]>([]);
  const [action, setAction] = useState('');
  const [percent, setPercent] = useState(20);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<{ message?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const [working, setWorking] = useState<string | null>(null);
  const router = useRouter();
  const all = rows.length > 0 && sel.length === rows.length;
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const [rowDelete, setRowDelete] = useState<any | null>(null);
  const deleteRow = () =>
    start(async () => {
      const res = await runSafely(() => deleteProductsAction([rowDelete.id]));
      setMsg(res);
      setRowDelete(null);
      router.refresh();
    });
  const duplicateRow = (id: string, title: string) => {
    setMsg(null);
    setWorking(`Duplicating “${title}” as a draft…`);
    start(async () => {
      const res = await runSafely(() => bulkAction([id], 'duplicate'));
      setWorking(null);
      setMsg(res);
      router.refresh();
    });
  };
  const run = () =>
    start(async () => {
      const res = await runSafely(() => (action === 'delete' ? deleteProductsAction(sel) : bulkAction(sel, action as any, percent)));
      setMsg(res);
      setConfirm(false);
      setSel([]);
      setAction('');
      router.refresh();
    });

  if (rows.length === 0) return <Empty title="No products match">Try clearing the filters.</Empty>;
  return (
    <>
      {pending && working && <p role="status" className="mb-3 rounded-lg bg-gold-soft px-3 py-2 text-sm text-ink">{working}</p>}
      {msg && (
        <div className="mb-3 space-y-1 text-sm">
          {msg.message && <p className="rounded-lg bg-success-bg px-3 py-2 text-success">{msg.message}</p>}
          {msg.error && <p className="rounded-lg bg-danger-bg px-3 py-2 text-danger">{msg.error}</p>}
        </div>
      )}
      {canWrite && (
        <div className={cx('mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-2 text-sm', !sel.length && 'opacity-60')}>
          <span className="px-2 text-ink-2">{sel.length} selected</span>
          <Select value={action} onChange={(e) => setAction(e.target.value)} className="h-8 w-56 text-xs" disabled={!sel.length} aria-label="Bulk action">
            <option value="">Bulk action…</option>
            <option value="publish">Publish (if complete)</option>
            <option value="unpublish">Unpublish (back to draft)</option>
            <option value="activate">Activate</option>
            <option value="deactivate">Deactivate</option>
            <option value="set_new">Set New In</option>
            <option value="unset_new">Remove New In</option>
            <option value="set_featured">Set Featured</option>
            <option value="unset_featured">Remove Featured</option>
            <option value="set_bestseller">Set Best Seller</option>
            <option value="unset_bestseller">Remove Best Seller</option>
            {canPrice && <option value="discount">Apply offer % off MRP</option>}
            {canPrice && <option value="duplicate">Duplicate as draft</option>}
            <option value="archive">Archive (hide, keep data)</option>
            {canPrice && <option value="delete">Delete permanently</option>}
          </Select>
          {action === 'discount' && (
            <span className="flex items-center gap-1">
              <Input type="number" min={1} max={90} value={percent} onChange={(e) => setPercent(Number(e.target.value))} className="h-8 w-20 text-xs" aria-label="Percent" /> %
            </span>
          )}
          <Button size="sm" variant="primary" disabled={!sel.length || !action || pending} onClick={() => setConfirm(true)}>Apply</Button>
        </div>
      )}
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Please confirm">
        <p className="text-sm text-ink-2">
          Apply <b>{action.replace(/_/g, ' ')}</b>{action === 'discount' ? ` (${percent}% off MRP)` : ''} to {sel.length} product(s)?
          {['publish', 'unpublish', 'deactivate', 'archive', 'discount', 'activate', 'delete'].includes(action) && ' This changes what customers see in the app.'}
          {action === 'delete' && <b className="mt-2 block text-danger">Deleting can’t be undone. Photos stay in the Media library.</b>}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant={action === 'archive' || action === 'delete' ? 'danger' : 'primary'} disabled={pending} onClick={run}>{pending ? 'Working…' : 'Yes, apply'}</Button>
        </div>
      </Modal>
      <Modal open={!!rowDelete} onClose={() => setRowDelete(null)} title="Delete product?">
        <p className="text-sm text-ink-2">
          Permanently delete <b>{rowDelete?.title}</b> ({rowDelete?.styleCode})? It disappears from the app immediately, with its colours, sizes, stock and reviews.
          Photos stay in the Media library. This can’t be undone. To only hide it, use Archive instead.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setRowDelete(null)}>Cancel</Button>
          <Button variant="danger" disabled={pending} onClick={deleteRow}>{pending ? 'Deleting…' : 'Yes, delete'}</Button>
        </div>
      </Modal>
      <Table>
        <thead>
          <tr>
            {canWrite && <Th className="w-8"><input type="checkbox" aria-label="Select all" checked={all} onChange={() => setSel(all ? [] : rows.map((r) => r.id))} /></Th>}
            <Th className="w-14"></Th>
            <Th>Style / name</Th>
            <Th>Category</Th>
            <Th className="text-right">Price / MRP</Th>
            <Th className="text-right">Stock</Th>
            <Th>Colours</Th>
            <Th>Flags</Th>
            <Th>Status</Th>
            <Th>Updated</Th>
            <Th className="text-right">Actions</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={cx('hover:bg-ivory-warm', sel.includes(r.id) && 'bg-gold-soft/40')}>
              {canWrite && <Td><input type="checkbox" aria-label={`Select ${r.title}`} checked={sel.includes(r.id)} onChange={() => toggle(r.id)} /></Td>}
              <Td>
                {r.thumbUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.thumbUrl} alt="" className="h-12 w-10 rounded-md bg-sand object-cover" onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} />
                ) : <div className="grid h-12 w-10 place-items-center rounded-md bg-danger-bg text-[9px] font-bold text-danger">NO IMG</div>}
              </Td>
              <Td>
                <Link href={`/products/${r.id}`} className="font-medium hover:text-gold">{r.title}</Link>
                <div className="text-xs text-ink-3">{r.styleCode} · {r.brand}</div>
              </Td>
              <Td className="text-xs text-ink-2">{r.department} · {r.category}{r.garmentType ? ` → ${r.garmentType}` : ''}</Td>
              <Td className="text-right tabular">
                <div>{inr(r.price)}</div>
                {r.mrp > r.price && <div className="text-xs text-ink-3"><s>{inr(r.mrp)}</s> <span className="text-danger">{r.discountPercent}% off</span></div>}
              </Td>
              <Td className="text-right tabular">
                {r.totalStock}
                {r.outCount > 0 && <div className="text-[11px] text-danger">{r.outCount} sold out</div>}
                {r.lowCount > 0 && <div className="text-[11px] text-warn">{r.lowCount} low</div>}
              </Td>
              <Td><div className="flex gap-1">{(r.colors ?? []).map((c: any) => <Swatch key={c.name} hex={c.hex} title={c.name} />)}</div></Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  {!r.isActive && <Badge tone="danger">Inactive</Badge>}
                  {r.isNew && <Badge tone="dark">New</Badge>}
                  {r.isFeatured && <Badge tone="gold">Featured</Badge>}
                  {r.isBestseller && <Badge>Best</Badge>}
                  {(r.isOffer || r.discountPercent > 0) && <Badge tone="danger">Offer</Badge>}
                </div>
              </Td>
              <Td><StatusBadge status={r.status} live={r.status === 'published' ? r.isLive : undefined} /></Td>
              <Td className="text-xs text-ink-3">{dateTime(r.updatedAt)}</Td>
              <Td className="text-right">
                <div className="flex justify-end gap-1">
                  <Link href={`/products/${r.id}`} className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-white px-2.5 py-1 text-xs font-medium hover:border-obsidian" aria-label={`Edit ${r.title}`}>
                    <Pencil size={13} /> Edit
                  </Link>
                  {canPrice && (
                    <button type="button" disabled={pending} onClick={() => duplicateRow(r.id, r.title)} title="Duplicate as draft" aria-label={`Duplicate ${r.title}`} className="rounded-lg border border-line-strong bg-white px-2 py-1 text-ink-2 hover:border-obsidian disabled:cursor-wait disabled:opacity-50">
                      <Copy size={13} />
                    </button>
                  )}
                  {canPrice && (
                    <button type="button" onClick={() => setRowDelete(r)} title="Delete" aria-label={`Delete ${r.title}`} className="rounded-lg border border-danger/40 bg-white px-2 py-1 text-danger hover:bg-danger-bg">
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
