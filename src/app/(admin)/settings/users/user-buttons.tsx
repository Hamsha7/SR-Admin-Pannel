'use client';
import { EntityFormButton } from '@/components/entity-form';
import { ROLES } from '@/shared/constants';
import { ROLE_LABELS } from '@/shared/permissions';
import { saveAdminUserAction } from '../../ops-actions';

const roleOptions = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }));

export function UserButtons({ row }: { row?: any }) {
  if (!row)
    return (
      <EntityFormButton variant="primary" label="Add admin" title="Add admin user" initial={{ role: 'viewer', isActive: true }} onSave={(v) => saveAdminUserAction(null, v)} fields={[
        { name: 'name', label: 'Name', type: 'text' },
        { name: 'email', label: 'Email', type: 'text', required: true },
        { name: 'password', label: 'Temporary password', type: 'text', required: true, hint: 'Share it privately; they can change it with “Forgot password”' },
        { name: 'role', label: 'Role', type: 'select', required: true, options: roleOptions },
        { name: 'isActive', label: 'Active', type: 'checkbox' },
      ]} />
    );
  return (
    <EntityFormButton variant="ghost" label="Edit" title={`Edit ${row.email}`} initial={row} onSave={(v) => saveAdminUserAction(row.userId, { ...v, email: row.email })} fields={[
      { name: 'name', label: 'Name', type: 'text' },
      { name: 'role', label: 'Role', type: 'select', required: true, options: roleOptions },
      { name: 'isActive', label: 'Active', type: 'checkbox' },
    ]} />
  );
}
