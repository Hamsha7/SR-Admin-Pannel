import Link from 'next/link';
import clsx from 'clsx';
import type { ComponentProps, ReactNode } from 'react';

export const cx = clsx;

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';
const BTN: Record<Variant, string> = {
  primary: 'bg-obsidian text-white hover:bg-ink border border-obsidian',
  secondary: 'bg-white text-ink border border-line-strong hover:border-ink-3',
  ghost: 'bg-transparent text-ink-2 hover:bg-sand border border-transparent',
  danger: 'bg-white text-danger border border-danger/40 hover:bg-danger-bg',
  gold: 'bg-gold text-white border border-gold hover:bg-gold-bright',
};
export const btnClass = (variant: Variant = 'secondary', size: 'sm' | 'md' = 'md') =>
  cx(
    'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
    size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm',
    BTN[variant],
  );

export function Button({ variant = 'secondary', size = 'md', className, ...p }: ComponentProps<'button'> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return <button type="button" {...p} className={cx(btnClass(variant, size), className)} />;
}

export function LinkButton({ variant = 'secondary', size = 'md', className, ...p }: ComponentProps<typeof Link> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return <Link {...p} className={cx(btnClass(variant, size), className)} />;
}

/** A width/height passed in className must win over the defaults (no tailwind-merge here). */
const sized = (className?: string) =>
  cx(!/(^|\s)(w-|min-w-|flex-)/.test(className ?? '') && 'w-full', !/(^|\s)h-/.test(className ?? '') && 'h-10');
export const inputClass =
  'rounded-lg border border-line-strong bg-white px-3 text-sm text-ink placeholder:text-ink-3 focus:border-gold focus:outline-none disabled:bg-sand disabled:text-ink-3';

export function Input({ className, ...p }: ComponentProps<'input'>) {
  return <input {...p} className={cx(inputClass, sized(className), className)} />;
}
export function Select({ className, ...p }: ComponentProps<'select'>) {
  return <select {...p} className={cx(inputClass, sized(className), 'pr-8', className)} />;
}
export function Textarea({ className, ...p }: ComponentProps<'textarea'>) {
  return <textarea {...p} className={cx(inputClass, sized(className ?? 'h-auto'), 'h-auto min-h-24 py-2 leading-relaxed', className)} />;
}

export function Field({ label, hint, error, required, children, htmlFor, className }: {
  label: ReactNode; hint?: ReactNode; error?: ReactNode; required?: boolean; children: ReactNode; htmlFor?: string; className?: string;
}) {
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-xs font-semibold uppercase tracking-wide text-ink-2">
        {label} {required && <span className="text-danger" aria-label="required">*</span>}
      </label>
      {children}
      {error ? <p className="text-xs text-danger">{error}</p> : hint ? <p className="text-xs text-ink-3">{hint}</p> : null}
    </div>
  );
}

export function Card({ title, actions, children, className, padded = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cx('rounded-xl border border-line bg-white', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="font-serif text-lg">{title}</h2>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

const BADGE: Record<string, string> = {
  neutral: 'bg-sand text-ink-2',
  dark: 'bg-obsidian text-white',
  gold: 'bg-gold-soft text-gold',
  success: 'bg-success-bg text-success',
  danger: 'bg-danger-bg text-danger',
  warn: 'bg-warn-bg text-warn',
};
export function Badge({ tone = 'neutral', children, className }: { tone?: keyof typeof BADGE; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide', BADGE[tone], className)}>{children}</span>;
}

export function StatusBadge({ status, live }: { status: string; live?: boolean }) {
  if (status === 'published') return <Badge tone={live === false ? 'warn' : 'success'}>{live === false ? 'Published · hidden' : 'Live'}</Badge>;
  if (status === 'scheduled') return <Badge tone="gold">Scheduled</Badge>;
  if (status === 'archived') return <Badge tone="neutral">Archived</Badge>;
  return <Badge tone="neutral">Draft</Badge>;
}

export function PageHeader({ title, subtitle, actions, crumbs }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; crumbs?: { href?: string; label: string }[] }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {crumbs && (
          <nav aria-label="Breadcrumb" className="mb-1 text-xs text-ink-3">
            {crumbs.map((c, i) => (
              <span key={i}>
                {c.href ? <Link href={c.href} className="hover:text-ink">{c.label}</Link> : c.label}
                {i < crumbs.length - 1 && <span className="mx-1.5">/</span>}
              </span>
            ))}
          </nav>
        )}
        <h1 className="font-serif text-3xl text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto rounded-xl border border-line bg-white', className)}>
      <table className="w-full text-left text-sm">{children}</table>
    </div>
  );
}
export const Th = ({ children, className, ...p }: ComponentProps<'th'>) => (
  <th {...p} className={cx('border-b border-line bg-ivory-warm px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3', className)}>{children}</th>
);
export const Td = ({ children, className, ...p }: ComponentProps<'td'>) => (
  <td {...p} className={cx('border-b border-line px-3 py-2.5 align-middle', className)}>{children}</td>
);

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line-strong bg-white px-6 py-12 text-center">
      <p className="font-serif text-lg">{title}</p>
      {children && <div className="mt-2 text-sm text-ink-2">{children}</div>}
    </div>
  );
}

export function Pagination({ page, total, perPage, href }: { page: number; total: number; perPage: number; href: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-ink-2">
      <span className="tabular">{total.toLocaleString('en-IN')} total · page {page} of {pages}</span>
      <div className="flex gap-2">
        {page > 1 ? <LinkButton size="sm" href={href(page - 1)}>Previous</LinkButton> : <span className={btnClass('secondary', 'sm') + ' opacity-40'}>Previous</span>}
        {page < pages ? <LinkButton size="sm" href={href(page + 1)}>Next</LinkButton> : <span className={btnClass('secondary', 'sm') + ' opacity-40'}>Next</span>}
      </div>
    </div>
  );
}

export function Swatch({ hex, title, size = 14 }: { hex: string; title?: string; size?: number }) {
  return <span title={title} className="inline-block rounded-full border border-line-strong" style={{ background: hex, width: size, height: size }} />;
}

export function Stat({ label, value, href, tone }: { label: string; value: ReactNode; href?: string; tone?: 'danger' | 'warn' | 'gold' }) {
  const body = (
    <div className={cx('rounded-xl border bg-white p-4 transition-colors', href && 'hover:border-gold', tone === 'danger' ? 'border-danger/30' : tone === 'warn' ? 'border-warn/30' : 'border-line')}>
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">{label}</p>
      <p className={cx('mt-2 font-serif text-3xl tabular', tone === 'danger' && 'text-danger', tone === 'warn' && 'text-warn', tone === 'gold' && 'text-gold')}>{value}</p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function FilterBar({ children, action }: { children: ReactNode; action?: string }) {
  return (
    <form action={action} method="get" className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-line bg-white p-3">
      {children}
      <button className={btnClass('primary', 'sm') + ' h-10'} type="submit">Apply</button>
    </form>
  );
}
