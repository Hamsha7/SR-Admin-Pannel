import { storage } from '@/providers';
import type { UrlFor } from '@/shared/mapping';

export const urlFor: UrlFor = (bucket, path, size = 'original') => storage().getPublicUrl(bucket, path, size);
