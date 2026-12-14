# Moving from Supabase to AWS later

The app only calls this project's `/v1` API, so the app does not change. Only `src/providers` imports Supabase.

| Piece | Supabase now | AWS later | Change |
|---|---|---|---|
| Database | Supabase Postgres | RDS / Aurora Postgres | `pg_dump` → `pg_restore`, change `DATABASE_URL`. Schema is plain Postgres. Use RDS Proxy (prepared statements already off). |
| Files | Supabase Storage (`product-images`, `product-videos`, `cms-media`) | S3 + CloudFront | Add `src/providers/s3/storage.ts` implementing `StorageProvider` (presigned PUT), copy buckets with `aws s3 sync`, set `MEDIA_BASE_URL` to CloudFront. Stored paths are bucket-relative, so DB rows stay the same. |
| Image sizes | Supabase render (Pro) | CloudFront + Lambda / Serverless Image Handler | Set `IMAGE_TRANSFORM_BASE_URL`. |
| Admin login | Supabase Auth | Cognito | Add `src/providers/cognito/auth.ts` implementing `AuthProvider`. `admin_users` is keyed by email, so roles carry over; staff reset passwords once. |
| Push | Expo | Expo (unchanged) | none |
| Hosting | Vercel | Amplify / ECS / Lambda | `next build` output, or `npm run api:standalone` for the API alone. |
| Cron | Vercel cron | EventBridge Scheduler | Call `/v1/jobs/tick` with the bearer secret. |
| Live updates | SSE polling the DB version | same | none (no Supabase Realtime used). |
