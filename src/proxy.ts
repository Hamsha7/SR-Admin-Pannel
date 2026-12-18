// Next.js 16 "proxy" (formerly middleware): refreshes the auth session cookie and guards admin pages.
import { NextResponse, type NextRequest } from 'next/server';
import { refreshSession } from './providers/session';
import { configErrorPage, configProblems } from './providers/config-check';

const PUBLIC = ['/local-media', '/login', '/forgot-password', '/reset-password', '/auth/callback'];
const SESSION_HOURS = Number(process.env.SESSION_HOURS ?? 12);

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith('/v1/') || pathname === '/v1') return NextResponse.next();

  const problems = configProblems();
  if (problems.length) {
    return new NextResponse(configErrorPage(problems), { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }

  let session: Awaited<ReturnType<typeof refreshSession>>;
  try {
    session = await refreshSession(req);
  } catch (e) {
    console.error('[proxy] session refresh failed', e);
    return new NextResponse(configErrorPage([`Could not reach Supabase Auth: ${(e as Error).message}. Check SUPABASE_URL and SUPABASE_ANON_KEY.`]), {
      status: 503,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  }
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + '/'));

  // 12-hour session timeout, measured from sign-in.
  const loginAt = Number(req.cookies.get('sr_login_at')?.value ?? 0);
  if (session.userId && !isPublic && (!loginAt || Date.now() - loginAt > SESSION_HOURS * 3600 * 1000)) {
    await session.signOut();
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '?expired=1';
    const r = NextResponse.redirect(url);
    session.res().cookies.getAll().forEach((c) => r.cookies.set(c));
    r.cookies.delete('sr_login_at');
    r.cookies.delete('sr_dev_user');
    return r;
  }

  if (!session.userId && !isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  return session.res();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|webp)$).*)'],
};
