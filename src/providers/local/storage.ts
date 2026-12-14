/**
 * LOCAL DEVELOPMENT ONLY: stores files in ./.local-media and serves them from /local-media/...
 * Enabled with STORAGE_PROVIDER=local. Lets you try uploads without a Supabase project.
 */
import { createHmac } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { StorageProvider } from '../types';

export const LOCAL_ROOT = path.resolve(process.cwd(), '.local-media');
const secret = () => process.env.LOCAL_UPLOAD_SECRET ?? 'dev-only-secret';
export const signLocal = (bucket: string, key: string) => createHmac('sha256', secret()).update(`${bucket}/${key}`).digest('hex').slice(0, 32);
export function safePath(bucket: string, key: string) {
  const p = path.resolve(LOCAL_ROOT, bucket, key);
  if (!p.startsWith(LOCAL_ROOT + path.sep)) throw new Error('bad path');
  return p;
}
const base = () => (process.env.MEDIA_BASE_URL ?? `${process.env.ADMIN_BASE_URL ?? 'http://localhost:3000'}/local-media`).replace(/\/$/, '');

export const localStorage: StorageProvider = {
  async getUploadUrl(bucket, key, contentType) {
    if (process.env.NODE_ENV === 'production') throw new Error('STORAGE_PROVIDER=local is for development only');
    const url = `/local-media/${bucket}/${key}?token=${signLocal(bucket, key)}`;
    return { url, method: 'PUT', headers: { 'content-type': contentType } };
  },
  getPublicUrl(bucket, key) {
    return `${base()}/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  },
  async putObject(bucket, key, body) {
    const p = safePath(bucket, key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, body);
  },
  async delete(bucket, key) {
    await rm(safePath(bucket, key), { force: true });
  },
  async ensureBuckets() {
    await mkdir(LOCAL_ROOT, { recursive: true });
  },
};
