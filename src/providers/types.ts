/**
 * Provider interfaces. Everything outside src/providers talks to these, never to Supabase directly,
 * so moving to AWS means adding an `aws` implementation and switching env vars (see docs/aws-migration.md).
 */
export type Bucket = 'product-images' | 'product-videos' | 'cms-media';
export const BUCKETS: Bucket[] = ['product-images', 'product-videos', 'cms-media'];
export type ImageSize = 'thumb' | 'card' | 'full' | 'original';

export interface StorageProvider {
  /** A short-lived URL the browser can PUT the file to directly. */
  getUploadUrl(bucket: Bucket, key: string, contentType: string): Promise<{ url: string; method: 'PUT'; headers: Record<string, string> }>;
  /** Public CDN URL for an object key. Images can be asked for in a resized variant. */
  getPublicUrl(bucket: string, key: string, size?: ImageSize): string;
  putObject(bucket: Bucket, key: string, body: Uint8Array, contentType: string): Promise<void>;
  delete(bucket: string, key: string): Promise<void>;
  ensureBuckets(): Promise<void>;
}

export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthProvider {
  /** The signed-in user for the current request, or null. */
  getUser(): Promise<AuthUser | null>;
  signInWithPassword(email: string, password: string): Promise<{ error?: string }>;
  sendPasswordReset(email: string, redirectTo: string): Promise<{ error?: string }>;
  /** Finish an emailed link (password reset) by turning its code into a session. */
  exchangeCode(code: string): Promise<{ error?: string }>;
  updatePassword(newPassword: string): Promise<{ error?: string }>;
  signOut(): Promise<void>;
  /** Admin-side user creation (invite flow). */
  createUser(email: string, password: string): Promise<{ id?: string; error?: string }>;
}

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}
export interface PushProvider {
  send(messages: PushMessage[]): Promise<{ sent: number; failed: number; invalidTokens: string[] }>;
}
