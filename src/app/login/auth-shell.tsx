import type { ReactNode } from 'react';

export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-ivory px-4">
      <div className="w-full max-w-sm">
        <p className="mb-1 text-center text-xs font-semibold uppercase tracking-[0.3em] text-gold">Saint Roman</p>
        <h1 className="mb-8 text-center font-serif text-3xl">{title}</h1>
        <div className="rounded-2xl border border-line bg-white p-6 shadow-sm">{children}</div>
      </div>
    </main>
  );
}
