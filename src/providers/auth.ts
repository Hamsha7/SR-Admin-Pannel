// Server-only (uses next/headers). Kept separate so scripts and the standalone API don't import Next.js.
import { supabaseAuth } from './supabase/auth';
import { devAuth } from './dev/auth';
import type { AuthProvider } from './types';

export function auth(): AuthProvider {
  const p = process.env.AUTH_PROVIDER ?? 'supabase';
  if (p === 'supabase') return supabaseAuth;
  if (p === 'dev') return devAuth;
  throw new Error(`Auth provider "${p}" is not implemented yet (see docs/aws-migration.md)`);
}
