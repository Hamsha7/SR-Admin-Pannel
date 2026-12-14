'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { getUploadTargetAction, registerMediaAction } from '@/app/(admin)/products/actions';
import { importFromUrlAction, listMediaAction } from '@/app/(admin)/media/actions';
import type { EditorMedia } from '@/server/repo/products';
import { IMAGE_RULES, VIDEO_RULES } from '@/shared/constants';
import { Modal } from './client';
import { Button, Input, cx } from './ui';

export type { EditorMedia };

export interface UploadResult {
  media?: EditorMedia;
  warnings: string[];
  error?: string;
}

const RATIOS: [string, number][] = [['9:16', 9 / 16], ['4:5', 4 / 5], ['1:1', 1], ['16:9', 16 / 9]];
const nearestRatio = (w: number, h: number) => RATIOS.reduce((best, r) => (Math.abs(w / h - r[1]) < Math.abs(w / h - best[1]) ? r : best))[0];

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Could not read image'));
    img.src = URL.createObjectURL(file);
  });
}

/** Converts JPG/PNG to WebP in the browser (long side capped at 2400 px). */
async function toWebp(file: File, img: HTMLImageElement): Promise<File> {
  if (file.type === 'image/webp') return file;
  const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.88));
  if (!blob || blob.type !== 'image/webp') return file; // browser without WebP encoding: keep original
  return new File([blob], file.name.replace(/\.(png|jpe?g)$/i, '') + '.webp', { type: 'image/webp' });
}

function videoMeta(file: File): Promise<{ duration: number; width: number; height: number; poster: Blob | null }> {
  return new Promise((res, rej) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.playsInline = true;
    v.src = URL.createObjectURL(file);
    v.onloadedmetadata = () => {
      v.currentTime = Math.min(1, v.duration / 2);
    };
    v.onseeked = () => {
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d')!.drawImage(v, 0, 0);
      c.toBlob((poster) => res({ duration: v.duration, width: v.videoWidth, height: v.videoHeight, poster }), 'image/webp', 0.85);
    };
    v.onerror = () => rej(new Error('Could not read video (use H.264 MP4 or MOV).'));
  });
}

async function put(file: Blob, name: string, folder: string, purpose: 'product' | 'cms' | 'poster', onProgress?: (p: number) => void) {
  const t = await getUploadTargetAction({ filename: name, contentType: file.type, size: file.size, folder, purpose });
  if ('error' in t && t.error) throw new Error(t.error);
  const target = t as { bucket: string; key: string; url: string; headers: Record<string, string> };
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', target.url);
    Object.entries(target.headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Upload failed (network)'));
    xhr.send(file);
  });
  return target;
}

export async function uploadFile(file: File, opts: { folder: string; purpose?: 'product' | 'cms'; altText?: string }, onProgress?: (p: number) => void): Promise<UploadResult> {
  const warnings: string[] = [];
  const purpose = opts.purpose ?? 'product';
  try {
    if (IMAGE_RULES.mimes.includes(file.type)) {
      if (file.size > IMAGE_RULES.maxBytes) return { warnings, error: `${file.name}: larger than 10 MB.` };
      const img = await loadImage(file);
      const short = Math.min(img.naturalWidth, img.naturalHeight);
      if (short < IMAGE_RULES.minShortSide) warnings.push(`${file.name}: ${img.naturalWidth}×${img.naturalHeight}px is below the 1200 px minimum; it may look soft in the app.`);
      const ratio = img.naturalWidth / img.naturalHeight;
      if (purpose === 'product' && Math.abs(ratio - 0.8) > 0.05) warnings.push(`${file.name}: not 4:5 portrait; the app will crop it.`);
      const webp = await toWebp(file, img);
      const t = await put(webp, webp.name, opts.folder, purpose, onProgress);
      const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
      const r = await registerMediaAction({
        kind: 'image', bucket: t.bucket as any, path: t.key, mime: webp.type, sizeBytes: webp.size,
        width: Math.round(img.naturalWidth * (webp === file ? 1 : scale)), height: Math.round(img.naturalHeight * (webp === file ? 1 : scale)),
        aspectRatio: nearestRatio(img.naturalWidth, img.naturalHeight), originalName: file.name, altText: opts.altText ?? null,
      });
      if ('error' in r && r.error) return { warnings, error: r.error };
      return { media: (r as { media: EditorMedia }).media, warnings };
    }
    if (VIDEO_RULES.mimes.includes(file.type)) {
      if (file.size > VIDEO_RULES.maxBytes) return { warnings, error: `${file.name}: larger than 100 MB.` };
      const meta = await videoMeta(file);
      if (meta.duration > VIDEO_RULES.recommendedMaxSec) warnings.push(`${file.name}: ${Math.round(meta.duration)} s is longer than the recommended 60 s.`);
      if (file.type === 'video/quicktime') warnings.push(`${file.name}: MOV may not play on Android; export as H.264 MP4 if possible.`);
      let posterMediaId: string | null = null;
      if (meta.poster) {
        const pt = await put(meta.poster, file.name.replace(/\.[a-z0-9]+$/i, '') + '-poster.webp', opts.folder, 'poster');
        const pr = await registerMediaAction({ kind: 'image', bucket: pt.bucket as any, path: pt.key, mime: 'image/webp', sizeBytes: meta.poster.size, width: meta.width, height: meta.height, originalName: 'poster', tags: ['poster'] });
        if ('media' in pr && pr.media) posterMediaId = pr.media.mediaId;
      }
      const t = await put(file, file.name, opts.folder, purpose, onProgress);
      const r = await registerMediaAction({
        kind: 'video', bucket: t.bucket as any, path: t.key, mime: file.type, sizeBytes: file.size, width: meta.width, height: meta.height,
        durationSec: Math.round(meta.duration * 100) / 100, aspectRatio: nearestRatio(meta.width, meta.height), posterMediaId, originalName: file.name,
      });
      if ('error' in r && r.error) return { warnings, error: r.error };
      return { media: (r as { media: EditorMedia }).media, warnings };
    }
    return { warnings, error: `${file.name}: only JPG, PNG, WebP images or MP4/MOV videos.` };
  } catch (e) {
    return { warnings, error: (e as Error).message };
  }
}

/** Drag-and-drop zone that uploads files in parallel and reports each result. */
export function DropZone({ accept, multiple = true, folder, purpose, onUploaded, children, compact }: {
  accept: string; multiple?: boolean; folder: string; purpose?: 'product' | 'cms'; onUploaded: (m: EditorMedia) => void; children?: ReactNode; compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState<{ text: string; tone: 'warn' | 'danger' }[]>([]);
  const handle = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).slice(0, multiple ? 20 : 1);
      setNotes([]);
      await Promise.all(
        list.map(async (f) => {
          setProgress((p) => ({ ...p, [f.name]: 0 }));
          const r = await uploadFile(f, { folder, purpose }, (x) => setProgress((p) => ({ ...p, [f.name]: x })));
          setProgress((p) => {
            const n = { ...p };
            delete n[f.name];
            return n;
          });
          setNotes((n) => [...n, ...r.warnings.map((w) => ({ text: w, tone: 'warn' as const })), ...(r.error ? [{ text: r.error, tone: 'danger' as const }] : [])]);
          if (r.media) onUploaded(r.media);
        }),
      );
    },
    [folder, purpose, multiple, onUploaded],
  );
  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); handle(e.dataTransfer.files); }}
        className={cx('grid cursor-pointer place-items-center rounded-lg border border-dashed text-center text-xs text-ink-3 transition-colors', compact ? 'h-24 p-2' : 'p-6', over ? 'border-gold bg-gold-soft' : 'border-line-strong hover:border-gold hover:bg-ivory-warm')}
      >
        {children ?? <span>Drop files or click to upload</span>}
        <input ref={input} type="file" hidden accept={accept} multiple={multiple} onChange={(e) => e.target.files && handle(e.target.files)} />
      </div>
      {Object.entries(progress).map(([name, p]) => (
        <div key={name} className="mt-1 text-[11px] text-ink-3">
          {name} <span className="ml-1 inline-block h-1 w-24 overflow-hidden rounded bg-sand align-middle"><span className="block h-1 bg-gold" style={{ width: `${Math.round(p * 100)}%` }} /></span>
        </div>
      ))}
      {notes.map((n, i) => <p key={i} className={cx('mt-1 text-[11px]', n.tone === 'danger' ? 'text-danger' : 'text-warn')}>{n.text}</p>)}
    </div>
  );
}

/** Pick from the media library, or paste an https URL. */
export function MediaPicker({ open, onClose, onPick, kind, purpose = 'product' }: { open: boolean; onClose: () => void; onPick: (m: EditorMedia) => void; kind?: 'image' | 'video'; purpose?: 'product' | 'cms' }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ rows: any[]; total: number } | null>(null);
  const [url, setUrl] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let cancel = false;
    listMediaAction({ q, kind, page }).then((d) => !cancel && setData(d));
    return () => { cancel = true; };
  }, [open, q, kind, page]);
  return (
    <Modal open={open} onClose={onClose} title="Media library" wide>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input placeholder="Search file name, tag or alt text" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="max-w-xs" />
        {kind !== 'video' && (
          <div className="flex flex-1 gap-2">
            <Input placeholder="…or paste an https:// image URL" value={url} onChange={(e) => setUrl(e.target.value)} />
            <Button disabled={!url || busy} onClick={async () => {
              setBusy(true); setErr(null);
              const r = await importFromUrlAction(url, purpose);
              setBusy(false);
              if (r.error) setErr(r.error); else if (r.media) { onPick(r.media); onClose(); setUrl(''); }
            }}>{busy ? 'Importing…' : 'Import'}</Button>
          </div>
        )}
      </div>
      {err && <p className="mb-3 text-sm text-danger">{err}</p>}
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
        {data?.rows.map((m) => (
          <button key={m.id} type="button" onClick={() => { onPick(m); onClose(); }} className="group overflow-hidden rounded-lg border border-line text-left hover:border-gold">
            <div className="aspect-[4/5] bg-sand">
              {m.kind === 'video'
                ? (m.posterUrl ? <img src={m.posterUrl} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-xs text-ink-3">VIDEO</div>)
                : <img src={m.thumbUrl} alt={m.altText ?? ''} className="h-full w-full object-cover" onError={(e) => ((e.target as HTMLImageElement).style.opacity = '0')} />}
            </div>
            <div className="truncate px-1.5 py-1 text-[10px] text-ink-3">{m.originalName ?? m.path}</div>
          </button>
        ))}
      </div>
      {data && data.rows.length === 0 && <p className="text-sm text-ink-3">No files found.</p>}
      {data && data.total > 48 && (
        <div className="mt-4 flex justify-end gap-2">
          <Button size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button size="sm" disabled={page * 48 >= data.total} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </Modal>
  );
}

export function MediaThumb({ m, className, onRemove, badge }: { m: EditorMedia | undefined; className?: string; onRemove?: () => void; badge?: ReactNode }) {
  return (
    <div className={cx('relative overflow-hidden rounded-lg border border-line bg-sand', className)}>
      {m ? (
        m.kind === 'video' ? (
          m.posterUrl ? <img src={m.posterUrl} alt="" className="h-full w-full object-cover" /> : <video src={m.url} className="h-full w-full object-cover" muted />
        ) : (
          <img src={m.thumbUrl} alt={m.altText ?? ''} className="h-full w-full object-cover" onError={(e) => ((e.target as HTMLImageElement).style.opacity = '0.15')} />
        )
      ) : null}
      {m?.needsPhoto && <span className="absolute inset-x-0 bottom-0 bg-warn-bg/95 py-0.5 text-center text-[9px] font-bold text-warn">NEEDS PHOTO</span>}
      {m?.kind === 'video' && <span className="absolute top-1 left-1 rounded bg-obsidian/80 px-1 text-[9px] text-white">▶ {m.durationSec ? `${Math.round(m.durationSec)}s` : ''} {m.aspectRatio ?? ''}</span>}
      {badge}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label="Remove" className="absolute top-1 right-1 grid h-5 w-5 place-items-center rounded-full bg-white/90 text-[10px] text-danger shadow hover:bg-white">✕</button>
      )}
    </div>
  );
}
