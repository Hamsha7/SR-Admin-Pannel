'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { getUploadTargetAction, registerMediaAction } from '@/app/(admin)/products/actions';
import { importFromUrlAction, listMediaAction } from '@/app/(admin)/media/actions';
import type { EditorMedia } from '@/server/repo/products';
import { IMAGE_MAX_SIDE, IMAGE_RULES, VIDEO_RULES } from '@/shared/constants';
import { Modal, runSafely } from './client';
import { Button, Input, cx } from './ui';

export type { EditorMedia };

export interface UploadResult {
  media?: EditorMedia;
  warnings: string[];
  error?: string;
}

const RATIOS: [string, number][] = [['9:16', 9 / 16], ['4:5', 4 / 5], ['1:1', 1], ['16:9', 16 / 9]];
const nearestRatio = (w: number, h: number) => RATIOS.reduce((best, r) => (Math.abs(w / h - r[1]) < Math.abs(w / h - best[1]) ? r : best))[0];
const PRODUCT_RATIO = 4 / 5;

interface Decoded { source: CanvasImageSource; width: number; height: number; close: () => void }

/** Decodes any image the browser can read, honouring the phone's EXIF rotation. */
async function decodeImage(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall back to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('This browser cannot read the image. Save it as JPG or PNG and try again (iPhone HEIC photos: set Camera → Formats → Most Compatible).'));
    i.src = url;
  });
  return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
}

/** Average colour of the image border, used to pad photos to 4:5 so the padding blends with the studio background. */
function edgeColour(d: Decoded): string {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(d.source, 0, 0, 32, 32);
  const px = ctx.getImageData(0, 0, 32, 32).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      if (x > 1 && x < 30 && y > 1 && y < 30) continue;
      const i = (y * 32 + x) * 4;
      r += px[i]; g += px[i + 1]; b += px[i + 2]; n++;
    }
  return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((r) => canvas.toBlob(r, type, quality));
}

export interface PreparedImage { blob: Blob; name: string; width: number; height: number; notes: string[] }

/**
 * Auto-adjusts a photo before upload: fixes rotation, pads product photos to 4:5 portrait (no cropping, so the
 * garment is never cut off), caps the long side at 2000 px, strips metadata and compresses to WebP (JPEG where
 * the browser can't make WebP), stepping quality down until it is under the 10 MB storage limit.
 */
export async function prepareImage(file: File, purpose: 'product' | 'cms'): Promise<PreparedImage> {
  const d = await decodeImage(file);
  try {
    const notes: string[] = [];
    let w = d.width, h = d.height;
    let canvasW = w, canvasH = h;
    const ratio = w / h;
    if (purpose === 'product' && Math.abs(ratio - PRODUCT_RATIO) > 0.02) {
      if (ratio > PRODUCT_RATIO) canvasH = Math.round(w / PRODUCT_RATIO);
      else canvasW = Math.round(h * PRODUCT_RATIO);
      notes.push(`${file.name}: adjusted to 4:5 portrait (padded, nothing cropped).`);
    }
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(canvasW, canvasH));
    if (scale < 1) notes.push(`${file.name}: resized from ${d.width}×${d.height}px.`);
    const cw = Math.round(canvasW * scale), ch = Math.round(canvasH * scale);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d')!;
    if (cw !== w || ch !== h) {
      ctx.fillStyle = edgeColour(d);
      ctx.fillRect(0, 0, cw, ch);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(d.source, Math.round((cw - w) / 2), Math.round((ch - h) / 2), w, h);

    let type = 'image/webp';
    let blob: Blob | null = null;
    for (const q of [0.86, 0.78, 0.68, 0.55]) {
      blob = await encode(canvas, type, q);
      if (!blob || blob.type !== 'image/webp') {
        type = 'image/jpeg';
        blob = await encode(canvas, type, q);
      }
      if (blob && blob.size <= IMAGE_RULES.maxBytes) break;
    }
    if (!blob) throw new Error(`${file.name}: could not process this image.`);
    if (blob.size > IMAGE_RULES.maxBytes) throw new Error(`${file.name}: still larger than 10 MB after compression.`);
    const base = file.name.replace(/\.[a-z0-9]+$/i, '') || 'photo';
    return { blob, name: `${base}.${type === 'image/webp' ? 'webp' : 'jpg'}`, width: cw, height: ch, notes };
  } finally {
    d.close();
  }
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
      const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * scale);
      c.height = Math.round(v.videoHeight * scale);
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
      c.toBlob((poster) => res({ duration: v.duration, width: v.videoWidth, height: v.videoHeight, poster }), 'image/webp', 0.85);
    };
    v.onerror = () => rej(new Error('Could not read video (use H.264 MP4 or MOV).'));
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Gets a signed upload URL and PUTs the file, retrying network hiccups (3 tries, fresh URL each time). */
async function put(file: Blob, name: string, folder: string, purpose: 'product' | 'cms' | 'poster', onProgress?: (p: number) => void) {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(800 * attempt);
    const t = await getUploadTargetAction({ filename: name, contentType: file.type, size: file.size, folder, purpose });
    if ('error' in t && t.error) throw new Error(t.error);
    const target = t as { bucket: string; key: string; url: string; headers: Record<string, string> };
    try {
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', target.url);
        xhr.timeout = 5 * 60 * 1000;
        Object.entries(target.headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
        xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
        xhr.onload = () => (xhr.status < 300 ? resolve() : reject(Object.assign(new Error(`Upload failed (${xhr.status}): ${xhr.responseText.slice(0, 160)}`), { status: xhr.status })));
        xhr.onerror = () => reject(new Error('Upload failed (network). Check your connection.'));
        xhr.ontimeout = () => reject(new Error('Upload timed out.'));
        xhr.send(file);
      });
      return target;
    } catch (e) {
      lastErr = e as Error;
      const status = (e as { status?: number }).status;
      if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) break; // not worth retrying
    }
  }
  throw lastErr ?? new Error('Upload failed');
}

export async function uploadFile(file: File, opts: { folder: string; purpose?: 'product' | 'cms'; altText?: string }, onProgress?: (p: number) => void): Promise<UploadResult> {
  const warnings: string[] = [];
  const purpose = opts.purpose ?? 'product';
  try {
    const isVideo = VIDEO_RULES.mimes.includes(file.type) || /\.(mp4|mov)$/i.test(file.name);
    if (!isVideo && (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp)$/i.test(file.name))) {
      if (file.size > IMAGE_RULES.maxInputBytes) return { warnings, error: `${file.name}: larger than 40 MB. Please export a smaller copy.` };
      const prepared = await prepareImage(file, purpose);
      warnings.push(...prepared.notes);
      const short = Math.min(prepared.width, prepared.height);
      if (short < IMAGE_RULES.minShortSide) warnings.push(`${file.name}: only ${prepared.width}×${prepared.height}px, below the 1200 px recommended; it may look soft in the app.`);
      const t = await put(prepared.blob, prepared.name, opts.folder, purpose, onProgress);
      const r = await registerMediaAction({
        kind: 'image', bucket: t.bucket as any, path: t.key, mime: prepared.blob.type, sizeBytes: prepared.blob.size,
        width: prepared.width, height: prepared.height, aspectRatio: nearestRatio(prepared.width, prepared.height),
        originalName: file.name, altText: opts.altText ?? null,
      });
      if ('error' in r && r.error) return { warnings, error: r.error };
      return { media: (r as { media: EditorMedia }).media, warnings };
    }
    if (isVideo) {
      if (file.size > VIDEO_RULES.maxBytes) return { warnings, error: `${file.name}: larger than 50 MB (Supabase limit). Export a shorter or lower-bitrate MP4.` };
      const type = file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : 'video/mp4');
      const vfile = file.type ? file : new File([file], file.name, { type });
      const meta = await videoMeta(vfile);
      if (meta.duration > VIDEO_RULES.recommendedMaxSec) warnings.push(`${file.name}: ${Math.round(meta.duration)} s is longer than the recommended 60 s.`);
      if (type === 'video/quicktime') warnings.push(`${file.name}: MOV may not play on Android; export as H.264 MP4 if possible.`);
      let posterMediaId: string | null = null;
      if (meta.poster) {
        const pt = await put(meta.poster, file.name.replace(/\.[a-z0-9]+$/i, '') + '-poster.webp', opts.folder, 'poster');
        const pr = await registerMediaAction({ kind: 'image', bucket: pt.bucket as any, path: pt.key, mime: 'image/webp', sizeBytes: meta.poster.size, width: meta.width, height: meta.height, originalName: 'poster', tags: ['poster'] });
        if ('media' in pr && pr.media) posterMediaId = pr.media.mediaId;
      }
      const t = await put(vfile, file.name, opts.folder, purpose, onProgress);
      const r = await registerMediaAction({
        kind: 'video', bucket: t.bucket as any, path: t.key, mime: type, sizeBytes: file.size, width: meta.width, height: meta.height,
        durationSec: Math.round(meta.duration * 100) / 100, aspectRatio: nearestRatio(meta.width, meta.height), posterMediaId, originalName: file.name,
      });
      if ('error' in r && r.error) return { warnings, error: r.error };
      return { media: (r as { media: EditorMedia }).media, warnings };
    }
    return { warnings, error: `${file.name}: only photos (JPG, PNG, WebP) or MP4/MOV videos.` };
  } catch (e) {
    return { warnings, error: (e as Error).message };
  }
}

/**
 * Drag-and-drop zone. Uploads up to 3 files at a time and keeps the chosen order, so the photos land in the
 * gallery in the order they were picked. `maxFiles` caps how many are accepted (e.g. the free slots out of 8).
 */
export function DropZone({ accept, multiple = true, folder, purpose, onUploaded, children, compact, maxFiles }: {
  accept: string; multiple?: boolean; folder: string; purpose?: 'product' | 'cms'; onUploaded: (m: EditorMedia) => void; children?: ReactNode; compact?: boolean; maxFiles?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<Record<string, { name: string; p: number }>>({});
  const [notes, setNotes] = useState<{ text: string; tone: 'warn' | 'danger' }[]>([]);
  const busy = Object.keys(progress).length > 0;
  const handle = useCallback(
    async (files: FileList | File[]) => {
      const all = Array.from(files);
      const cap = Math.max(0, Math.min(multiple ? 20 : 1, maxFiles ?? 20));
      const list = all.slice(0, cap);
      const extra: { text: string; tone: 'warn' | 'danger' }[] = [];
      if (all.length > list.length) extra.push({ text: cap === 0 ? 'No free photo slots left here (max 8). Remove one first.' : `Only ${cap} more photo(s) fit here (max 8); the rest were skipped.`, tone: 'danger' });
      setNotes(extra);
      const results: (EditorMedia | undefined)[] = new Array(list.length);
      let next = 0;
      const worker = async () => {
        while (next < list.length) {
          const idx = next++;
          const f = list[idx];
          const key = `${idx}-${f.name}-${f.size}-${Date.now()}`;
          setProgress((p) => ({ ...p, [key]: { name: f.name, p: 0 } }));
          const r = await uploadFile(f, { folder, purpose }, (x) => setProgress((p) => ({ ...p, [key]: { name: f.name, p: x } })));
          setProgress((p) => {
            const n = { ...p };
            delete n[key];
            return n;
          });
          setNotes((n) => [...n, ...r.warnings.map((w) => ({ text: w, tone: 'warn' as const })), ...(r.error ? [{ text: r.error, tone: 'danger' as const }] : [])]);
          results[idx] = r.media;
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, list.length) }, worker));
      // add in the order the files were chosen, not the order they finished
      for (const m of results) if (m) onUploaded(m);
      if (input.current) input.current.value = '';
    },
    [folder, purpose, multiple, onUploaded, maxFiles],
  );
  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-disabled={busy}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        onClick={() => !busy && input.current?.click()}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); handle(e.dataTransfer.files); }}
        className={cx('grid cursor-pointer place-items-center rounded-lg border border-dashed text-center text-xs text-ink-3 transition-colors', compact ? 'h-24 p-2' : 'p-6', over ? 'border-gold bg-gold-soft' : 'border-line-strong hover:border-gold hover:bg-ivory-warm', busy && 'cursor-wait opacity-70')}
      >
        {busy ? <span>Uploading {Object.keys(progress).length} file(s)…</span> : children ?? <span>Drop files or click to upload</span>}
        <input ref={input} type="file" hidden accept={accept} multiple={multiple} onChange={(e) => e.target.files && handle(e.target.files)} />
      </div>
      {Object.entries(progress).map(([k, { name, p }]) => (
        <div key={k} className="mt-1 truncate text-[11px] text-ink-3">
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
    listMediaAction({ q, kind, page })
      .then((d) => !cancel && setData(d))
      .catch((e) => !cancel && setErr(`Could not load the library: ${(e as Error).message}`));
    return () => { cancel = true; };
  }, [open, q, kind, page]);
  return (
    <Modal open={open} onClose={onClose} title="Media library" wide>
      <div className="mb-4 flex flex-wrap gap-2">
        {/* Enter must not submit the form this picker sits in (e.g. the category / banner editor) */}
        <Input placeholder="Search file name, tag or alt text" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} className="max-w-xs" />
        {kind !== 'video' && (
          <div className="flex flex-1 gap-2">
            <Input placeholder="…or paste an https:// image URL" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
            <Button disabled={!url || busy} onClick={async () => {
              setBusy(true); setErr(null);
              const r = await runSafely(() => importFromUrlAction(url, purpose));
              setBusy(false);
              if (r.error) setErr(r.error); else if ('media' in r && r.media) { onPick(r.media); onClose(); setUrl(''); }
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
      {m?.needsPhoto ? (
        <span className="absolute inset-x-0 bottom-0 bg-warn-bg/95 py-0.5 text-center text-[9px] font-bold text-warn" title="Old screenshot crop (low resolution, may have text baked in). Upload a clean photo.">REPLACE PHOTO</span>
      ) : m?.kind === 'image' && m.width && m.height && Math.min(m.width, m.height) < 800 ? (
        <span className="absolute inset-x-0 bottom-0 bg-warn-bg/95 py-0.5 text-center text-[9px] font-bold text-warn" title={`Only ${m.width}×${m.height}px: will look blurry on phones. 1200 px+ recommended.`}>LOW RES {m.width}×{m.height}</span>
      ) : null}
      {m?.kind === 'video' && <span className="absolute top-1 left-1 rounded bg-obsidian/80 px-1 text-[9px] text-white">▶ {m.durationSec ? `${Math.round(m.durationSec)}s` : ''} {m.aspectRatio ?? ''}</span>}
      {badge}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label="Remove" className="absolute top-1 right-1 grid h-5 w-5 place-items-center rounded-full bg-white/90 text-[10px] text-danger shadow hover:bg-white">✕</button>
      )}
    </div>
  );
}
