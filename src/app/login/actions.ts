'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/providers/auth';
import { sql } from '@/server/db';

export async function signIn(_prev: { error?: string } | undefined, form: FormData) {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const next = String(form.get('next') ?? '/');
  if (!email || !password) return { error: 'Enter your email and password.' };
  const { error } = await auth().signInWithPassword(email, password);
  if (error) return { error: 'Email or password is incorrect.' };
  const user = await auth().getUser();
  const [admin] = user ? await sql`select is_active from admin_users where user_id = ${user.id}` : [];
  if (!admin?.isActive) {
    await auth().signOut();
    return { error: 'This account does not have admin access. Ask an owner to add you.' };
  }
  await sql`update admin_users set last_login_at = now() where user_id = ${user!.id}`;
  (await cookies()).set('sr_login_at', String(Date.now()), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' });
  redirect(next.startsWith('/') && !next.startsWith('//') ? next : '/');
}

export async function signOut() {
  await auth().signOut();
  (await cookies()).delete('sr_login_at');
  redirect('/login');
}

export async function requestReset(_prev: { ok?: boolean; error?: string } | undefined, form: FormData) {
  const email = String(form.get('email') ?? '').trim();
  if (!email) return { error: 'Enter your email.' };
  const h = await headers();
  const origin = process.env.ADMIN_BASE_URL ?? `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`;
  await auth().sendPasswordReset(email, `${origin}/auth/callback?next=/reset-password`);
  return { ok: true }; // same answer whether or not the email exists
}

export async function setNewPassword(_prev: { error?: string } | undefined, form: FormData) {
  const p1 = String(form.get('password') ?? '');
  const p2 = String(form.get('confirm') ?? '');
  if (p1.length < 10) return { error: 'Use at least 10 characters.' };
  if (p1 !== p2) return { error: 'The two passwords do not match.' };
  const { error } = await auth().updatePassword(p1);
  if (error) return { error };
  (await cookies()).set('sr_login_at', String(Date.now()), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' });
  redirect('/');
}
