// Serves and accepts uploads for STORAGE_PROVIDER=local (development only).
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { safePath, signLocal } from '@/providers/local/storage';

const TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.mov': 'video/quicktime' };
const enabled = () => process.env.STORAGE_PROVIDER === 'local' && process.env.NODE_ENV !== 'production';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  if (!enabled()) return new NextResponse('Not found', { status: 404 });
  const [bucket, ...rest] = (await params).path.map(decodeURIComponent);
  try {
    const file = await readFile(safePath(bucket, rest.join('/')));
    return new NextResponse(file, { headers: { 'content-type': TYPES[path.extname(rest.at(-1) ?? '').toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'public, max-age=60' } });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  if (!enabled()) return new NextResponse('Not found', { status: 404 });
  const [bucket, ...rest] = (await params).path.map(decodeURIComponent);
  const key = rest.join('/');
  if (req.nextUrl.searchParams.get('token') !== signLocal(bucket, key)) return new NextResponse('Forbidden', { status: 403 });
  const p = safePath(bucket, key);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, Buffer.from(await req.arrayBuffer()));
  return NextResponse.json({ ok: true });
}
