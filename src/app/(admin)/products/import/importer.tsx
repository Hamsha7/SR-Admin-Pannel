'use client';
import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Badge, Button, Card, Table, cx } from '@/components/ui';
import type { ImportOutcome, ImportPreview } from '@/server/repo/product-import';
import { commitImportAction, previewImportAction } from './actions';

function downloadCsv(name: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function Importer() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [results, setResults] = useState<ImportOutcome[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [pending, start] = useTransition();
  const [phase, setPhase] = useState<'preview' | 'import' | null>(null);

  const pick = (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setResults(null);
    setError(null);
    setPreview(null);
    setPhase('preview');
    start(async () => {
      const fd = new FormData();
      fd.set('file', f);
      const p = await previewImportAction(fd);
      setPhase(null);
      if (p.error) setError(p.error);
      setPreview(p);
    });
  };

  const commit = () => {
    if (!file) return;
    setPhase('import');
    start(async () => {
      const fd = new FormData();
      fd.set('file', file);
      const r = await commitImportAction(fd);
      setPhase(null);
      if (r.error) setError(r.error);
      else setResults(r.results ?? []);
    });
  };

  const valid = preview?.rows.filter((r) => r.valid) ?? [];
  const invalid = preview?.rows.filter((r) => !r.valid) ?? [];

  return (
    <div className="flex flex-col gap-5">
      <Card title="1. Get the template">
        <div className="flex flex-wrap items-center gap-4 text-sm text-ink-2">
          <a href="/products/import/template" className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-3 py-2 text-white hover:opacity-90">
            <Download size={15} /> Download Excel template
          </a>
          <p className="max-w-2xl">
            One row per product. The <b>Lists</b> sheet shows the valid categories, garment types, sizes and fit specs. Photos go in as https links
            (copied into Saint Roman storage, up to 8 per colour). A row with an existing Style Code updates that product; blank cells keep the current value.
          </p>
        </div>
      </Card>

      <Card title="2. Upload your file">
        <div
          role="button"
          tabIndex={0}
          onClick={() => !pending && input.current?.click()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}
          className={cx('grid cursor-pointer place-items-center gap-2 rounded-lg border border-dashed p-8 text-center text-sm text-ink-3', over ? 'border-gold bg-gold-soft' : 'border-line-strong hover:border-gold hover:bg-ivory-warm')}
        >
          <FileSpreadsheet size={28} className="text-gold" />
          {file ? <span className="font-medium text-ink">{file.name}</span> : <span>Drop an .xlsx or .csv file here, or click to choose</span>}
          {phase === 'preview' && <span>Checking every row…</span>}
          <input ref={input} type="file" hidden accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {error && <p className="mt-3 rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p>}
        {preview?.unknownHeaders.length ? <p className="mt-2 text-xs text-warn">Ignored columns: {preview.unknownHeaders.join(', ')}</p> : null}
      </Card>

      {preview && preview.rows.length > 0 && !results && (
        <Card
          title={<span className="flex flex-wrap items-center gap-2">3. Check the preview <Badge tone="success">{valid.length} ready</Badge>{invalid.length > 0 && <Badge tone="danger">{invalid.length} with errors (will be skipped)</Badge>}</span>}
          actions={
            <div className="flex gap-2">
              {invalid.length > 0 && (
                <Button size="sm" onClick={() => downloadCsv('import-errors.csv', [['Row', 'Style Code', 'Product', 'Errors', 'Warnings'], ...invalid.map((r) => [r.rowNumber, r.styleCode, r.title, r.errors.join(' | '), r.warnings.join(' | ')])])}>
                  Download error report
                </Button>
              )}
              <Button size="sm" variant="primary" disabled={pending || valid.length === 0} onClick={commit}>
                <Upload size={13} className="mr-1 inline" />{phase === 'import' ? 'Importing… (photos take a few seconds each)' : `Import ${valid.length} product${valid.length === 1 ? '' : 's'}`}
              </Button>
            </div>
          }
          padded={false}
        >
          <Table>
            <thead>
              <tr><th>Row</th><th>Action</th><th>Style code</th><th>Product</th><th>Price</th><th>Variants</th><th>Photos</th><th>Publish</th><th>Problems</th></tr>
            </thead>
            <tbody>
              {preview.rows.map((r) => (
                <tr key={r.rowNumber} className={cx(!r.valid && 'bg-danger-bg/40')}>
                  <td className="tabular">{r.rowNumber}</td>
                  <td>{r.valid ? <Badge tone={r.action === 'create' ? 'gold' : 'neutral'}>{r.action === 'create' ? 'New' : 'Update'}</Badge> : <Badge tone="danger">Skip</Badge>}</td>
                  <td className="font-mono text-xs">{r.styleCode || '(auto)'}</td>
                  <td className="max-w-[220px] truncate">{r.title}</td>
                  <td className="tabular">{r.price ? `₹${r.price.toLocaleString('en-IN')}` : '—'}</td>
                  <td className="tabular">{r.variantCount || '—'}</td>
                  <td className="tabular">{r.photoCount || '—'}</td>
                  <td>{r.publish ? 'Yes' : 'Draft'}</td>
                  <td className="max-w-[420px] text-xs">
                    {r.errors.map((e, i) => <p key={i} className="text-danger">{e}</p>)}
                    {r.warnings.map((w, i) => <p key={i} className="text-warn">{w}</p>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      {results && (
        <Card
          title={<span className="flex flex-wrap items-center gap-2">Import finished
            <Badge tone="success">{results.filter((r) => r.status === 'created').length} created</Badge>
            <Badge>{results.filter((r) => r.status === 'updated').length} updated</Badge>
            {results.some((r) => r.status === 'skipped' || r.status === 'failed') && <Badge tone="danger">{results.filter((r) => r.status === 'skipped' || r.status === 'failed').length} not imported</Badge>}
          </span>}
          actions={<Button size="sm" onClick={() => downloadCsv('import-report.csv', [['Row', 'Style Code', 'Product', 'Result', 'Status in app', 'Notes'], ...results.map((r) => [r.rowNumber, r.styleCode, r.title, r.status, r.liveStatus ?? '', r.messages.join(' | ')])])}>Download report</Button>}
          padded={false}
        >
          <Table>
            <thead><tr><th>Row</th><th>Result</th><th>Style code</th><th>Product</th><th>Status</th><th>Notes</th></tr></thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.rowNumber}>
                  <td className="tabular">{r.rowNumber}</td>
                  <td><Badge tone={r.status === 'created' ? 'success' : r.status === 'updated' ? 'neutral' : 'danger'}>{r.status}</Badge></td>
                  <td className="font-mono text-xs">{r.styleCode}</td>
                  <td>{r.productId ? <Link href={`/products/${r.productId}`} className="text-gold hover:underline">{r.title}</Link> : r.title}</td>
                  <td>{r.liveStatus ?? '—'}</td>
                  <td className="max-w-[460px] text-xs">{r.messages.map((m, i) => <p key={i} className={r.status === 'failed' || r.status === 'skipped' ? 'text-danger' : 'text-warn'}>{m}</p>)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
