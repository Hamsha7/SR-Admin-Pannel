'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Badge, Button, Empty, Field, Input } from '@/components/ui';
import { ConfirmAction, Modal, ChipsInput } from '@/components/client';
import { DropZone, MediaThumb, uploadFile } from '@/components/media';
import { deleteMediaAction, replaceMediaAction, updateMediaMetaAction } from './actions';

export function MediaUpload() {
  const router = useRouter();
  const [count, setCount] = useState(0);
  return (
    <div className="mb-4">
      <DropZone accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" folder="library" purpose="cms" onUploaded={() => { setCount((c) => c + 1); router.refresh(); }}>
        <span className="text-sm">Drop images or videos here, or click to upload · images up to 10 MB (converted to WebP), videos up to 100 MB</span>
      </DropZone>
      {count > 0 && <p className="mt-1 text-xs text-success">{count} file(s) uploaded.</p>}
    </div>
  );
}

export function MediaGrid({ rows, canWrite }: { rows: any[]; canWrite: boolean }) {
  const [edit, setEdit] = useState<any | null>(null);
  if (!rows.length) return <Empty title="No files yet" />;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {rows.map((m) => {
          const uses = m.productUses + m.contentUses + m.placementUses + m.notificationUses;
          return (
            <button key={m.id} type="button" onClick={() => setEdit(m)} className="overflow-hidden rounded-xl border border-line bg-white text-left hover:border-gold">
              <MediaThumb m={m} className="aspect-[4/5] rounded-none border-0" />
              <div className="p-2">
                <p className="truncate text-xs">{m.originalName ?? m.path.split('/').pop()}</p>
                <p className="text-[11px] text-ink-3">
                  {uses ? `Used in ${[m.productUses && `${m.productUses} product${m.productUses > 1 ? 's' : ''}`, m.contentUses && `${m.contentUses} banner${m.contentUses > 1 ? 's' : ''}`, m.placementUses && `${m.placementUses} video slot${m.placementUses > 1 ? 's' : ''}`, m.notificationUses && 'notification'].filter(Boolean).join(', ')}` : 'Not used'}
                </p>
              </div>
            </button>
          );
        })}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="File details" wide>
        {edit && <MediaDetails m={edit} canWrite={canWrite} onClose={() => setEdit(null)} />}
      </Modal>
    </>
  );
}

function MediaDetails({ m, canWrite, onClose }: { m: any; canWrite: boolean; onClose: () => void }) {
  const [alt, setAlt] = useState(m.altText ?? '');
  const [tags, setTags] = useState<string[]>(m.tags ?? []);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const uses = m.productUses + m.contentUses + m.placementUses + m.notificationUses;
  return (
    <div className="grid gap-6 md:grid-cols-[280px_1fr]">
      <div>
        {m.kind === 'video' ? <video src={m.url} controls className="w-full rounded-lg bg-obsidian" /> : <img src={m.url} alt={m.altText ?? ''} className="w-full rounded-lg bg-sand" />}
        <a href={m.url} target="_blank" rel="noreferrer" className="mt-2 block truncate text-xs text-gold hover:underline">{m.path}</a>
      </div>
      <div className="flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap gap-2">
          <Badge>{m.kind}</Badge><Badge>{m.bucket}</Badge>
          {m.width && <Badge>{m.width}×{m.height}</Badge>}
          {m.durationSec && <Badge>{Math.round(m.durationSec)} s</Badge>}
          {m.aspectRatio && <Badge>{m.aspectRatio}</Badge>}
          {m.sizeBytes && <Badge>{(m.sizeBytes / 1024 / 1024).toFixed(2)} MB</Badge>}
          {m.needsPhoto && <Badge tone="warn">Needs photo</Badge>}
        </div>
        <p className="text-ink-2">{uses ? `In use: ${m.productUses} product(s), ${m.contentUses} app banner(s), ${m.placementUses} video slot(s), ${m.notificationUses} notification(s).` : 'Not used anywhere.'}</p>
        <Field label="Alt text (accessibility)"><Input value={alt} disabled={!canWrite} onChange={(e) => setAlt(e.target.value)} /></Field>
        <Field label="Tags"><ChipsInput value={tags} onChange={setTags} placeholder="Add tag" /></Field>
        {msg && <p className="text-sm text-danger">{msg}</p>}
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" disabled={pending} onClick={() => start(async () => { const r = await updateMediaMetaAction(m.id, alt, tags); if (r.error) setMsg(r.error); else { router.refresh(); onClose(); } })}>Save details</Button>
            <label className="cursor-pointer">
              <span className="inline-flex h-10 items-center rounded-lg border border-line-strong bg-white px-4 text-sm hover:border-ink-3">Replace file…</span>
              <input type="file" hidden accept={m.kind === 'video' ? 'video/mp4,video/quicktime' : 'image/jpeg,image/png,image/webp'} onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                start(async () => {
                  // upload a new object, then point this media id at it (all references follow)
                  const up = await uploadFile(f, { folder: m.path.split('/').slice(0, -1).join('/') || 'library', purpose: m.bucket === 'cms-media' ? 'cms' : 'product' });
                  if (up.error || !up.media) return setMsg(up.error ?? 'Upload failed');
                  const r = await replaceMediaAction(m.id, up.media.mediaId);
                  if (r.error) setMsg(r.error); else { router.refresh(); onClose(); }
                });
              }} />
            </label>
            {uses === 0 ? (
              <ConfirmAction label="Delete" size="md" confirmText="Delete this file permanently?" action={async () => { const r = await deleteMediaAction(m.id); if (!r.error) onClose(); return r; }} />
            ) : <span className="text-xs text-ink-3">Delete is blocked while the file is in use.</span>}
          </div>
        )}
      </div>
    </div>
  );
}
