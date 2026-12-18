// Used by scripts (no Next.js request context).
import { createClient } from '@supabase/supabase-js';
import { env } from '../env';

export async function createAuthUserWithServiceRole(email: string, password: string) {
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error && /already/i.test(error.message)) {
    const list = await admin.auth.admin.listUsers({ perPage: 1000 });
    const u = list.data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    if (u) {
      // Existing user: set the given password, so admin:create also works as "reset this admin's password".
      const upd = await admin.auth.admin.updateUserById(u.id, { password, email_confirm: true });
      if (upd.error) throw new Error(upd.error.message);
      return u.id;
    }
  }
  if (error || !data.user) throw new Error(error?.message ?? 'createUser failed');
  return data.user.id;
}
