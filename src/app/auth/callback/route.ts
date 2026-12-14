// Emailed links (password reset) land here with ?code=… ; exchange it for a session.
import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { auth } from '@/providers/auth';

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const next = req.nextUrl.searchParams.get('next') ?? '/';
  if (code) {
    const { error } = await auth().exchangeCode(code);
    if (!error) (await cookies()).set('sr_login_at', String(Date.now()), { httpOnly: true, sameSite: 'lax', path: '/' });
  }
  return NextResponse.redirect(new URL(next.startsWith('/') && !next.startsWith('//') ? next : '/', req.url));
}
