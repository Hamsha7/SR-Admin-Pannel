'use client';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Button, btnClass, cx } from './ui';

export function SubmitButton({ children, variant = 'primary', size = 'md', className, name, value }: { children: ReactNode; variant?: 'primary' | 'secondary' | 'gold' | 'danger' | 'ghost'; size?: 'sm' | 'md'; className?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={cx(btnClass(variant, size), className)}>
      {pending ? 'Working…' : children}
    </button>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    // React re-dispatches a nested dialog's "close" event to its parent dialogs, so closing the media picker
    // (or picking a photo) used to close the whole form behind it. Only react to our own dialog closing.
    <dialog ref={ref} onClose={(e) => { if (e.target === e.currentTarget) onClose(); }} className={cx('m-auto rounded-2xl border border-line bg-white p-0 shadow-2xl backdrop:bg-obsidian/40', wide ? 'w-[min(1100px,95vw)]' : 'w-[min(560px,95vw)]')}>
      {open && (
        <div>
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="font-serif text-lg">{title}</h2>
            <button type="button" onClick={onClose} className="text-ink-3 hover:text-ink" aria-label="Close">✕</button>
          </div>
          <div className="max-h-[80vh] overflow-y-auto p-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}

/**
 * Calls a server action and turns a thrown error (network drop, expired session, server crash) into
 * `{ error }`, so a button never silently does nothing.
 */
export async function runSafely<T extends { error?: string } | void>(fn: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { error: /failed to fetch|network/i.test(msg) ? 'Could not reach the server. Check your connection and try again.' : msg || 'Something went wrong. Please try again.' };
  }
}

/** Runs a server action after a confirmation step (every destructive action asks first). */
export function ConfirmAction({ label, confirmText, action, variant = 'danger', size = 'sm', done }: {
  label: ReactNode; confirmText: string; action: () => Promise<{ error?: string } | void>; variant?: 'danger' | 'secondary' | 'primary' | 'gold'; size?: 'sm' | 'md'; done?: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>{label}</Button>
      <Modal open={open} onClose={() => { setOpen(false); setError(null); }} title="Please confirm">
        <p className="text-sm text-ink-2">{confirmText}</p>
        {error && <p className="mt-3 rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await runSafely(action);
                if (res && res.error) setError(res.error);
                else {
                  setOpen(false);
                  setError(null);
                  if (done) router.push(done);
                  else router.refresh();
                }
              })
            }
          >
            {pending ? 'Working…' : 'Yes, continue'}
          </Button>
        </div>
      </Modal>
    </>
  );
}

/** Runs a server action from a button and shows the error inline. */
export function ActionButton({ children, action, variant = 'secondary', size = 'sm', className, label }: { children: ReactNode; label?: string; action: () => Promise<{ error?: string } | void>; variant?: 'primary' | 'secondary' | 'gold' | 'danger' | 'ghost'; size?: 'sm' | 'md'; className?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span className="inline-flex flex-col">
      <Button variant={variant} size={size} className={className} aria-label={label} title={label} disabled={pending} onClick={() => start(async () => {
        const r = await runSafely(action);
        if (r && r.error) setError(r.error); else { setError(null); router.refresh(); }
      })}>{pending ? '…' : children}</Button>
      {error && <span className="mt-1 text-xs text-danger">{error}</span>}
    </span>
  );
}

export function Toggle({ checked, onChange, label, disabled, id }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; id?: string }) {
  return (
    <label className={cx('inline-flex cursor-pointer items-center gap-2 text-sm', disabled && 'cursor-not-allowed opacity-50')}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative h-5 w-9 rounded-full transition-colors', checked ? 'bg-gold' : 'bg-line-strong')}
      >
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
      {label}
    </label>
  );
}

/** Warn before leaving a page with unsaved changes. */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);
}

export function ChipsInput({ value, onChange, placeholder, max, maxLen }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; max?: number; maxLen?: number }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (!v || value.includes(v) || (max && value.length >= max)) return;
    onChange([...value, maxLen ? v.slice(0, maxLen) : v]);
    setDraft('');
  };
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-line-strong bg-white px-2 py-1.5 focus-within:border-gold">
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-full bg-sand px-2.5 py-0.5 text-xs">
          {v}
          <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="text-ink-3 hover:text-danger">✕</button>
        </span>
      ))}
      {(!max || value.length < max) && (
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          placeholder={placeholder}
          className="min-w-32 flex-1 border-none bg-transparent text-sm outline-none"
        />
      )}
    </div>
  );
}

export function Flash({ message, tone = 'success' }: { message?: string | null; tone?: 'success' | 'danger' | 'warn' }) {
  if (!message) return null;
  const cls = tone === 'success' ? 'bg-success-bg text-success' : tone === 'warn' ? 'bg-warn-bg text-warn' : 'bg-danger-bg text-danger';
  return <div role="status" className={cx('mb-4 rounded-lg px-4 py-3 text-sm', cls)}>{message}</div>;
}
