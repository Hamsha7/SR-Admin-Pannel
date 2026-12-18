# Saint Roman Admin Panel

Admin panel and content API for the Saint Roman app. Staff manage products, photos, videos, stock,
categories, home/explore page content, coupons, offers, notifications, reviews, orders and returns here.
The app reads everything from this project's own `/v1` API (it never talks to Supabase directly), so
moving to AWS later means swapping providers, not rewriting the app.

**Stack:** Next.js 16 (App Router) + Tailwind v4, Hono `/v1` API, Postgres (Supabase now), Supabase
Storage + Supabase Auth behind provider interfaces (`src/providers`), Expo push.

## 1. What you need from Supabase

Create a project at supabase.com (region: Mumbai `ap-south-1` is closest), then copy these into `.env.local`:

| Variable | Where to find it |
|---|---|
| `DATABASE_URL` | Project Settings → Database → Connection string → **Transaction pooler** (port 6543). Put your DB password in it. |
| `SUPABASE_URL` | Project Settings → API → Project URL |
| `SUPABASE_ANON_KEY` | Project Settings → API → `anon` public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → `service_role` key (secret, server only, never put it in the app) |

Also set `CRON_SECRET` (any long random string) and `ADMIN_BASE_URL` (e.g. `http://localhost:3000`, later your real admin URL).
In Supabase → Authentication → URL Configuration, add `<ADMIN_BASE_URL>/auth/callback` to Redirect URLs (for password reset).
Optional: `EXPO_ACCESS_TOKEN` for push, `IMAGE_TRANSFORM_BASE_URL` for resized images (Supabase Pro).
See `.env.example` for the full list.

## 2. Run it

Needs Node 20+.

```bash
npm install
cp .env.example .env.local        # then fill in the values above
npm run db:migrate                # creates all tables
npm run db:seed -- --assets "C:\Users\hamsh\Downloads\saint-roman-build-main\saint-roman-build-main\src\assets\images"
npm run admin:create -- you@example.com "StrongPassword123" owner "Your Name"
npm run dev                       # open http://localhost:3000
```

The seed loads the 30 products from the current app catalog (published, so the app looks the same),
3 sample products from the requirements sheet (as drafts), categories, page sections, coupons and demo
orders. `--assets` only **reads** the app's image folder and uploads copies to storage; nothing in the
app folder is changed. Leave `--assets` out to seed without photos.

Roles for `admin:create`: `owner`, `admin`, `catalog_editor`, `content_editor` (cannot change prices),
`support`, `viewer`. After the first owner exists, add more staff in **Settings → Users**.

### Try it without Supabase

With a local Postgres you can run everything offline:

```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/sr_admin
AUTH_PROVIDER=dev
DEV_AUTH_PASSWORD=devpass12345
STORAGE_PROVIDER=local
```

Sign in with any email created by `admin:create` plus `DEV_AUTH_PASSWORD`. Files go to `.local-media/`.
Both dev providers refuse to run in production.

## 3. Deploy (Vercel)

1. Push this folder to a private GitHub repo (`.env.local` is git-ignored, never commit it), then in Vercel: **Add New → Project → Import** that repo. Framework is detected as Next.js.
2. **Environment variables** (Settings → Environment Variables), same names as `.env.local`:
   `DATABASE_URL` (use the **6543 transaction pooler** URL on Vercel; the code turns off query pipelining there, which is what used to hang),
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_PROVIDER=supabase`, `STORAGE_PROVIDER=supabase`,
   `CRON_SECRET`, `SESSION_HOURS=12`, `ADMIN_BASE_URL=https://<your-project>.vercel.app`.
3. Deploy. `vercel.json` pins functions to **dub1 (Dublin)**, next to the Supabase database in eu-west-1, so every query is ~1 ms instead of ~200 ms from India. Saving products and Excel imports are much faster there than on a laptop.
4. Supabase → Authentication → URL Configuration: set Site URL to the Vercel URL and add `https://<your-project>.vercel.app/auth/callback` to Redirect URLs (password reset emails).
5. Point the app's API base URL at `https://<your-project>.vercel.app/v1` (it then works on any network, not just home Wi-Fi).

Cron: `vercel.json` calls `/v1/jobs/tick` once a day (the Hobby plan allows only daily crons). Scheduled products already go live on time
without it (the app API checks publish dates itself); the tick sends scheduled notifications. For notifications on the minute, use Vercel Pro
(`*/5 * * * *`) or a free external cron (e.g. cron-job.org) calling `GET /v1/jobs/tick` with header `Authorization: Bearer <CRON_SECRET>`.

The `/v1` API can also run on its own: `npm run api:standalone` (port `PORT`, default 4000).

## 4. How publishing works

- A product shows in the app only when status is **Published** (or Scheduled and the time has passed).
- Publishing is blocked until the checklist in the editor is green: name, style code, category and garment type,
  description, main photo, MRP and price, sizes, colours, SKU + stock per size/colour, fabric, care, return rule
  and the category's required attributes.
- No video, missing detail photos or small images are **warnings**, not blockers.
- MRP is required; discount % is calculated from MRP and price.
- Return window: pick 7-day or 14-day (or sealed/no return) per category, overridable per product.
- Every save bumps a catalog version. The app can listen on `GET /v1/live` (server-sent events) or poll
  `GET /v1/version`, so changes appear within seconds without an app release.
- Every change is recorded in **Settings → Audit log**.

### Editing a product

- **Products list:** every row has **Edit**, **Duplicate** and **Delete** buttons. Bulk actions include Archive (hide, keep data) and Delete permanently.
- **Product page:** Archive, Restore as draft, Duplicate and Delete at the top.
- **Product page text tab:** fills the app's *Atelier Specifications* sections: description + bullet points, fabric/traceability/craft,
  care rituals, delivery & doorstep fitting (blank = store default), extra sections, Fit Intelligence note, % recommend and starting rating.
  The four section headings and the default delivery/fit texts are in **Settings**.
- **Photos:** drop any phone photos (up to 40 MB each). They are turned upright, fitted to 4:5 portrait without cropping (padded with the photo's own
  background colour), resized to 2000 px and compressed to WebP before upload, with automatic retries. Up to **8 photos per colour** (and 8 extra detail
  photos); drag thumbnails to set the swipe order. The `/v1` API returns them in exactly that order (main photo first). Old screenshot crops are marked
  **REPLACE PHOTO**, small images **LOW RES**; Media library → "Needs photo" lists them all.
- **Import from Excel** (Products → Import from Excel): download the template, one row per product (existing Style Code = update, blank cells keep
  values), photos as https links (copied into our storage). Preview shows errors per row before anything is saved; error and result reports download as CSV.
- **Banners:** tick "Text is part of the image" when the picture already contains its headline/button; the app then shows the image only.
- **Photos by colour tab:** each colour has its own photo set. In the app, tapping a colour switches the gallery to that colour's photos
  (try it in the preview on the right).
- **Reviews:** add, edit, approve, reject or delete reviews. The shown rating = starting rating + approved reviews.

## 5. API for the app (`/v1`)

`GET /health`, `/version`, `/catalog?updated_since=`, `/products/:slug` (with `reviews`), `/products/:slug/reviews`, `/pages/:page`
(`home`, `explore`, `new_in`, `offers`, `women`, `men`, `kids`), `/coupons`, `/settings`, `/notifications`,
`/live` (SSE); `POST /push-tokens`. Product JSON matches the app's current `Product` type, plus extra fields
(`colors[].images` per-colour photo sets, `specifications` for the accordion sections, `fitNote`, `mediaByColor`, `videos`,
`variants`, `soldOut`, `stockLeft`). Connecting the app is a separate step, see
`docs/app-integration.md`.

## 6. Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` | Type check |
| `npm test` | Unit tests (set `TEST_DATABASE_URL` to an empty test DB to also run integration tests) |
| `npm run db:migrate` | Apply `db/migrations/*.sql` |
| `npm run db:seed [-- --reset] [-- --assets <dir>]` | Seed data (refuses on production) |
| `npm run seed:catalog -- <path to app src/data/catalog.ts>` | Re-extract `db/seed/catalog-products.json` from the app's catalog file (read only) |
| `npm run admin:create -- <email> <password> <role> [name]` | Create an admin user, or reset an existing admin's password |
| `npm run api:standalone` | Run only the `/v1` API with Node |

## 7. Layout

```
db/migrations      SQL schema (plain Postgres, RLS on, no Supabase-only features)
db/seed            seed data from the app + requirements sheet
scripts/           migrate, seed, create-admin, extract-catalog
src/app/(admin)    admin pages
src/app/v1         mounts the Hono API
src/server         db, auth, repositories, jobs, API
src/providers      storage / auth / push (supabase, expo, local, dev)
src/shared         permissions, validation, SKU generators, product → app mapping
tests/             vitest
docs/              AWS migration, app integration
```

## 8. Defaults chosen (change any time)

- **Kids**: category exists and is active, but has no products yet, so its tab shows nothing until products are added.
- **Orders, customers, returns**: the app has no real checkout yet, so these screens work on demo data. Status changes,
  notes and refunds are recorded but no payment gateway is connected.
- **Admin users**: created with `admin:create` or in Settings → Users; sign in is email + password with password reset.
- Seeded products have one photo each (from the app) and no per-colour photos, care info or attributes; the
  dashboard lists what is missing. They stay live while you fill these in.
- Image resizing needs Supabase Pro (`IMAGE_TRANSFORM_BASE_URL`); without it the original WebP is served.
