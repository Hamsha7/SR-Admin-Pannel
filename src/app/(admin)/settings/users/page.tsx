import { requireAdmin } from '@/server/auth';
import { listAdmins } from '@/server/repo/ops';
import { Badge, Card, PageHeader, Table, Td, Th } from '@/components/ui';
import { ROLE_LABELS, ROLE_PERMISSIONS } from '@/shared/permissions';
import { ROLES } from '@/shared/constants';
import { dateTime } from '@/lib/format';
import { UserButtons } from './user-buttons';

export const metadata = { title: 'Admin users' };

export default async function UsersPage() {
  await requireAdmin('users.manage');
  const rows = await listAdmins();
  return (
    <>
      <PageHeader title="Admin users & roles" subtitle="Roles live in our own table (not the login provider), so they survive the move to AWS." actions={<UserButtons />} />
      <Table>
        <thead><tr><Th>Name</Th><Th>Email</Th><Th>Role</Th><Th>Status</Th><Th>Last sign-in</Th><Th></Th></tr></thead>
        <tbody>
          {rows.map((u: any) => (
            <tr key={u.userId}>
              <Td>{u.name || '—'}</Td><Td className="text-xs">{u.email}</Td><Td><Badge tone="gold">{ROLE_LABELS[u.role as keyof typeof ROLE_LABELS]}</Badge></Td>
              <Td>{u.isActive ? <Badge tone="success">active</Badge> : <Badge tone="danger">disabled</Badge>}</Td>
              <Td className="text-xs">{dateTime(u.lastLoginAt)}</Td>
              <Td className="text-right"><UserButtons row={JSON.parse(JSON.stringify(u))} /></Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Card title="What each role can do" className="mt-6">
        <ul className="grid gap-2 text-sm md:grid-cols-2">
          {ROLES.map((r) => <li key={r}><b>{ROLE_LABELS[r]}:</b> <span className="text-ink-2">{ROLE_PERMISSIONS[r].length ? ROLE_PERMISSIONS[r].join(', ') : 'read-only'}</span></li>)}
        </ul>
      </Card>
    </>
  );
}
