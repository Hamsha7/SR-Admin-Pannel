import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { env } from '../env';
import type { AuthProvider } from '../types';

async function serverClient() {
  const store = await cookies();
  return createServerClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // called from a Server Component: the proxy refreshes the session instead
        }
      },
    },
  });
}

function serviceClient() {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
}

export const supabaseAuth: AuthProvider = {
  async getUser() {
    const sb = await serverClient();
    const { data } = await sb.auth.getUser();
    if (!data.user) return null;
    return { id: data.user.id, email: data.user.email ?? '' };
  },
  async signInWithPassword(email, password) {
    const sb = await serverClient();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    return { error: error?.message };
  },
  async sendPasswordReset(email, redirectTo) {
    const sb = await serverClient();
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
    return { error: error?.message };
  },
  async exchangeCode(code) {
    const sb = await serverClient();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    return { error: error?.message };
  },
  async updatePassword(newPassword) {
    const sb = await serverClient();
    const { error } = await sb.auth.updateUser({ password: newPassword });
    return { error: error?.message };
  },
  async signOut() {
    const sb = await serverClient();
    await sb.auth.signOut();
  },
  async createUser(email, password) {
    const { data, error } = await serviceClient().auth.admin.createUser({ email, password, email_confirm: true });
    return { id: data.user?.id, error: error?.message };
  },
};
