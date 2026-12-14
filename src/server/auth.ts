import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { auth } from '@/providers/auth';
import { sql } from './db';
import { can, type Permission } from '@/shared/permissions';
import type { Role } from '@/shared/constants';

export interface AdminSession {
  id: string;
  email: string;
  name: string;
  role: Role;
}

/** Current admin for this request (roles come from our admin_users table, not the auth provider). */
export const getAdmin = cache(async (): Promise<AdminSession | null> => {
  const user = await auth().getUser();
  if (!user) return null;
  const [row] = await sql`select user_id, email, name, role, is_active from admin_users where user_id = ${user.id}`;
  if (!row || !row.isActive) return null;
  return { id: row.userId, email: row.email, name: row.name || row.email, role: row.role };
});

/** For pages: redirect to login if signed out. */
export async function requireAdmin(permission?: Permission): Promise<AdminSession> {
  const admin = await getAdmin();
  if (!admin) redirect('/login');
  if (permission && !can(admin.role, permission)) redirect('/?denied=' + permission);
  return admin;
}

/** For server actions: throw instead of redirecting so the form can show the error. */
export async function assertCan(permission: Permission): Promise<AdminSession> {
  const admin = await getAdmin();
  if (!admin) throw new Error('Your session has ended. Please sign in again.');
  if (!can(admin.role, permission)) throw new Error(`Your role (${admin.role}) can't do this.`);
  return admin;
}
