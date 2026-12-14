/**
 * The only place that chooses implementations. To move to AWS, add providers/aws/* and switch on env here.
 *   STORAGE_PROVIDER=supabase | s3
 *   AUTH_PROVIDER=supabase | cognito
 */
import { supabaseStorage } from './supabase/storage';
import { expoPush } from './expo/push';
import { localStorage } from './local/storage';
import type { PushProvider, StorageProvider } from './types';

export * from './types';

export function storage(): StorageProvider {
  const p = process.env.STORAGE_PROVIDER ?? 'supabase';
  if (p === 'supabase') return supabaseStorage;
  if (p === 'local') return localStorage;
  throw new Error(`Storage provider "${p}" is not implemented yet (see docs/aws-migration.md)`);
}

export function push(): PushProvider {
  return expoPush;
}
