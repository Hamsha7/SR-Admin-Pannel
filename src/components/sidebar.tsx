'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from './ui';
import {
  LayoutDashboard, Shirt, FolderTree, Boxes, Images, LayoutTemplate, TicketPercent, Bell, Star, Package, Settings, Video, Undo2, Users, ScrollText, Percent,
} from 'lucide-react';

const ICONS = { LayoutDashboard, Shirt, FolderTree, Boxes, Images, LayoutTemplate, TicketPercent, Bell, Star, Package, Settings, Video, Undo2, Users, ScrollText, Percent };
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; group: string };

export function Sidebar({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <nav aria-label="Main" className="flex flex-col gap-5 px-3 py-4">
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-3">{g}</p>
          <ul className="flex flex-col gap-0.5">
            {items.filter((i) => i.group === g).map((i) => {
              const Icon = ICONS[i.icon];
              const active = i.href === '/' ? path === '/' : path === i.href || path.startsWith(i.href + '/');
              return (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    aria-current={active ? 'page' : undefined}
                    className={cx('flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors', active ? 'bg-obsidian text-white' : 'text-ink-2 hover:bg-sand hover:text-ink')}
                  >
                    <Icon size={16} strokeWidth={1.75} />
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
