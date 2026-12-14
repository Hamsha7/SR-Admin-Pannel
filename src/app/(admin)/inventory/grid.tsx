'use client';
import Link from 'next/link';
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Empty, Swatch, Table, Td, Th, cx } from '@/components/ui';
import { Modal } from '@/components/client';
import { importStockCsvAction, updateStockAction } from './actions';

export function InventoryGrid({ rows, canWrite }: { rows: any[]; canWrite: boolean }) {
  if (!rows.length) return <Empty title="No variants match" />;
  return (
    <Table>
      <thead><tr><Th>SKU</Th><Th>Product</Th><Th>Colour</Th><Th>Size</Th><Th className="w-32">Stock</Th><Th className="w-32">Low-stock at</Th><Th></Th></tr></thead>
      <tbody>{rows.map((r) => <Row key={r.id} r={r} canWrite={canWrite} />)}</tbody>
    </Table>
  );
}

function Row({ r, canWrite }: { r: any; canWrite: boolean }) {
  const [qty, setQty] = useState<number>(r.stockQty);
  const [th, setTh] = useState<number>(r.lowStockThreshold);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | string>('idle');
  const [, start] = useTransition();
  const dirty = qty !== r.stockQty || th !== r.lowStockThreshold;
  const tone = qty === 0 ? 'bg-danger-bg/50' : qty <= th ? 'bg-warn-bg/60' : '';
  const save = () => start(async () => {
    setState('saving');
    const res = await updateStockAction(r.sku, qty, th);
    setState(res.error ?? 'saved');
  });
  return (
    <tr className={cx(tone, !r.isActive && 'opacity-50')}>
      <Td className="font-mono text-xs">{r.sku}</Td>
      <Td><Link href={`/products/${r.productId}`} className="hover:text-gold">{r.title}</Link><div className="text-xs text-ink-3">{r.styleCode}</div></Td>
      <Td><span className="flex items-center gap-1.5"><Swatch hex={r.hex} />{r.color}</span></Td>
      <Td>{r.size}</Td>
      <Td><input aria-label={`Stock for ${r.sku}`} type="number" min={0} disabled={!canWrite} value={qty} onChange={(e) => { setQty(Math.max(0, Number(e.target.value))); setState('idle'); }} onKeyDown={(e) => e.key === 'Enter' && dirty && save()} className="h-8 w-24 rounded border border-line-strong px-2 tabular" /></Td>
      <Td><input aria-label={`Threshold for ${r.sku}`} type="number" min={0} disabled={!canWrite} value={th} onChange={(e) => { setTh(Math.max(0, Number(e.target.value))); setState('idle'); }} className="h-8 w-20 rounded border border-line-strong px-2 tabular" /></Td>
      <Td className="w-28 text-xs">
        {canWrite && dirty && state !== 'saving' && <Button size="sm" variant="primary" onClick={save}>Save</Button>}
        {state === 'saving' && 'Saving…'}
        {state === 'saved' && !dirty && <span className="text-success">Saved</span>}
        {state === 'saved' && dirty && null}
        {!['idle', 'saving', 'saved'].includes(state) && <span className="text-danger">{state}</span>}
      </Td>
    </tr>
  );
}

export function CsvImport() {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<{ message?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  const router = useRouter();
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>Import CSV</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Import stock from CSV">
        <p className="text-sm text-ink-2">Columns: <code>sku, stock_qty</code> (optional <code>low_stock_threshold</code>). Tip: export first, edit the numbers, import back. Every change is logged.</p>
        <input ref={file} type="file" accept=".csv,text/csv" className="mt-4 text-sm" />
        {msg?.message && <p className="mt-3 rounded-lg bg-success-bg p-3 text-sm text-success">{msg.message}</p>}
        {msg?.error && <p className="mt-3 rounded-lg bg-danger-bg p-3 text-sm text-danger">{msg.error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setOpen(false)}>Close</Button>
          <Button variant="primary" disabled={pending} onClick={() => start(async () => {
            const f = file.current?.files?.[0];
            if (!f) return setMsg({ error: 'Choose a CSV file.' });
            setMsg(await importStockCsvAction(await f.text()));
            router.refresh();
          })}>{pending ? 'Importing…' : 'Import'}</Button>
        </div>
      </Modal>
    </>
  );
}
