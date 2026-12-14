import Link from 'next/link';
import { requireAdmin } from '@/server/auth';
import { can } from '@/shared/permissions';
import { ROLE_LABELS } from '@/shared/permissions';
import { Sidebar, type NavItem } from '@/components/sidebar';
import { signOut } from '../login/actions';
import { Search } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const r = admin.role;
  const items: (NavItem & { show: boolean })[] = [
    { href: '/', label: 'Dashboard', icon: 'LayoutDashboard', group: 'Overview', show: true },
    { href: '/products', label: 'Products', icon: 'Shirt', group: 'Catalog', show: true },
    { href: '/categories', label: 'Categories & attributes', icon: 'FolderTree', group: 'Catalog', show: true },
    { href: '/inventory', label: 'Inventory', icon: 'Boxes', group: 'Catalog', show: true },
    { href: '/media', label: 'Media library', icon: 'Images', group: 'Catalog', show: true },
    { href: '/content', label: 'App content', icon: 'LayoutTemplate', group: 'Merchandising', show: true },
    { href: '/videos', label: 'Video placements', icon: 'Video', group: 'Merchandising', show: true },
    { href: '/offers', label: 'Offers', icon: 'Percent', group: 'Merchandising', show: true },
    { href: '/coupons', label: 'Coupons', icon: 'TicketPercent', group: 'Merchandising', show: true },
    { href: '/notifications', label: 'Notifications', icon: 'Bell', group: 'Merchandising', show: true },
    { href: '/reviews', label: 'Reviews', icon: 'Star', group: 'Customers', show: true },
    { href: '/orders', label: 'Orders', icon: 'Package', group: 'Customers', show: true },
    { href: '/returns', label: 'Returns', icon: 'Undo2', group: 'Customers', show: true },
    { href: '/customers', label: 'Customers', icon: 'Users', group: 'Customers', show: true },
    { href: '/settings', label: 'Store settings', icon: 'Settings', group: 'Admin', show: true },
    { href: '/settings/users', label: 'Admin users', icon: 'Users', group: 'Admin', show: can(r, 'users.manage') },
    { href: '/settings/audit', label: 'Audit log', icon: 'ScrollText', group: 'Admin', show: can(r, 'audit.read') },
  ];
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 overflow-y-auto border-r border-line bg-ivory-warm md:block">
        <Link href="/" className="block border-b border-line px-6 py-5">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.35em] text-gold">Saint Roman</span>
          <span className="font-serif text-xl">Atelier Admin</span>
        </Link>
        <Sidebar items={items.filter((i) => i.show).map(({ show: _s, ...i }) => i)} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-4 border-b border-line bg-ivory/90 px-4 backdrop-blur md:px-8">
          <Link href="/" className="font-serif text-lg md:hidden">SR Admin</Link>
          <form action="/products" method="get" className="relative max-w-md flex-1" role="search">
            <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" aria-hidden />
            <label htmlFor="global-search" className="sr-only">Search products</label>
            <input id="global-search" name="q" placeholder="Search name, style code or SKU" className="h-9 w-full rounded-full border border-line-strong bg-white pr-3 pl-9 text-sm focus:border-gold focus:outline-none" />
          </form>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <div className="hidden text-right leading-tight sm:block">
              <div className="font-medium">{admin.name}</div>
              <div className="text-xs text-ink-3">{ROLE_LABELS[admin.role]}</div>
            </div>
            <form action={signOut}><button className="rounded-lg border border-line-strong px-3 py-1.5 text-xs hover:bg-sand">Sign out</button></form>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}
