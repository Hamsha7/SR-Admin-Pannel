import { NextResponse, type NextRequest } from 'next/server';
import { refreshSupabaseSession } from './supabase/session';

/** Used by src/proxy.ts: refresh the session cookie and report who is signed in. */
export async function refreshSession(req: NextRequest) {
  const p = process.env.AUTH_PROVIDER ?? 'supabase';
  if (p === 'dev') {
    if (process.env.NODE_ENV === 'production') throw new Error('AUTH_PROVIDER=dev is not allowed in production');
    const res = NextResponse.next({ request: req });
    return { res: () => res, userId: req.cookies.get('sr_dev_user')?.value ?? null, signOut: async () => {} };
  }
  return refreshSupabaseSession(req);
}
