/**
 * LOCAL DEVELOPMENT ONLY: sign in as any active admin with DEV_AUTH_PASSWORD, no Supabase Auth needed.
 * Enabled with AUTH_PROVIDER=dev. Refuses to run when NODE_ENV=production.
 */
import { cookies } from 'next/headers';
import postgres from 'postgres';
import type { AuthProvider } from '../types';

function guard() {
  if (process.env.NODE_ENV === 'production') throw new Error('AUTH_PROVIDER=dev is not allowed in production');
}
let db: postgres.Sql | null = null;
const q = () => (db ??= postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 }));

export const devAuth: AuthProvider = {
  async getUser() {
    guard();
    const email = (await cookies()).get('sr_dev_user')?.value;
    if (!email) return null;
    const [row] = await q()`select user_id from admin_users where email = ${email}`;
    return row ? { id: row.user_id as string, email } : null;
  },
  async signInWithPassword(email, password) {
    guard();
    if (!process.env.DEV_AUTH_PASSWORD || password !== process.env.DEV_AUTH_PASSWORD) return { error: 'bad credentials' };
    const [row] = await q()`select 1 from admin_users where email = ${email.toLowerCase()} and is_active`;
    if (!row) return { error: 'not an admin' };
    (await cookies()).set('sr_dev_user', email.toLowerCase(), { httpOnly: true, sameSite: 'lax', path: '/' });
    return {};
  },
  async sendPasswordReset() {
    return {};
  },
  async exchangeCode() {
    return {};
  },
  async updatePassword() {
    return { error: 'Not available in dev auth' };
  },
  async signOut() {
    (await cookies()).delete('sr_dev_user');
  },
  async createUser() {
    guard();
    return { id: crypto.randomUUID() };
  },
};
