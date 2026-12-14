import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env, optionalEnv } from '../env';
import { BUCKETS, type Bucket, type ImageSize, type StorageProvider } from '../types';

const WIDTHS: Record<Exclude<ImageSize, 'original'>, number> = { thumb: 200, card: 600, full: 1600 };

let admin: SupabaseClient | null = null;
function client() {
  if (!admin) {
    admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  }
  return admin;
}

/** Public base, e.g. https://xyz.supabase.co/storage/v1/object/public (or a CloudFront URL after the AWS move). */
function mediaBase() {
  return (optionalEnv('MEDIA_BASE_URL') ?? `${env('SUPABASE_URL')}/storage/v1/object/public`).replace(/\/$/, '');
}

export const supabaseStorage: StorageProvider = {
  async getUploadUrl(bucket, key, contentType) {
    const { data, error } = await client().storage.from(bucket).createSignedUploadUrl(key, { upsert: true });
    if (error || !data) throw new Error(`Could not create upload URL: ${error?.message}`);
    return { url: data.signedUrl, method: 'PUT', headers: { 'content-type': contentType, 'x-upsert': 'true' } };
  },

  getPublicUrl(bucket, key, size = 'original') {
    // e.g. https://xyz.supabase.co/storage/v1/render/image/public (needs Supabase image transformations, Pro plan)
    const transformBase = optionalEnv('IMAGE_TRANSFORM_BASE_URL');
    const isImage = /\.(png|jpe?g|webp)$/i.test(key);
    if (transformBase && isImage && size !== 'original') {
      return `${transformBase.replace(/\/$/, '')}/${bucket}/${encodeKey(key)}?width=${WIDTHS[size]}&quality=80&resize=contain`;
    }
    return `${mediaBase()}/${bucket}/${encodeKey(key)}`;
  },

  async putObject(bucket, key, body, contentType) {
    const { error } = await client().storage.from(bucket).upload(key, body, { contentType, upsert: true });
    if (error) throw new Error(`Upload failed for ${bucket}/${key}: ${error.message}`);
  },

  async delete(bucket, key) {
    const { error } = await client().storage.from(bucket).remove([key]);
    if (error) throw new Error(`Delete failed: ${error.message}`);
  },

  async ensureBuckets() {
    const { data } = await client().storage.listBuckets();
    const have = new Set((data ?? []).map((b) => b.name));
    for (const b of BUCKETS as Bucket[]) {
      if (!have.has(b)) {
        const { error } = await client().storage.createBucket(b, {
          public: true,
          fileSizeLimit: b === 'product-videos' ? 100 * 1024 * 1024 : 10 * 1024 * 1024,
          allowedMimeTypes:
            b === 'product-videos'
              ? ['video/mp4', 'video/quicktime', 'image/jpeg', 'image/png', 'image/webp']
              : ['image/jpeg', 'image/png', 'image/webp'],
        });
        if (error) throw new Error(`Could not create bucket ${b}: ${error.message}`);
      }
    }
  },
};

function encodeKey(key: string) {
  return key.split('/').map(encodeURIComponent).join('/');
}
