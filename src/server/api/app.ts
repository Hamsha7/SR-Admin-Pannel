/**
 * The app's read API, versioned under /v1. Plain Hono: runs inside Next.js today (src/app/v1/[[...path]]/route.ts),
 * and the same `api` object runs on Node (src/server/standalone.ts), AWS Lambda (hono/aws-lambda) or ECS later.
 * The mobile app must only ever call these endpoints, never Supabase.
 */
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { catalogVersion, liveProductIds } from '../repo/catalog-read';
import {
  activeCoupons, appProductsByIds, pageSections, publicNotifications, publicSettings, publicTaxonomy, registerPushToken,
  publicReviews, submitReview,
} from '../repo/public-content';
import { runScheduledJobs } from '../jobs';
import { registerCustomerRoutes } from './customer';
import { registerShareRoutes } from './share';
import { PAGES } from '@/shared/constants';
import { configProblems } from '@/providers/config-check';
import { sql } from '../db';

export const api = new Hono().basePath('/v1');

api.use('*', cors({ origin: '*', allowMethods: ['GET', 'POST', 'OPTIONS'], allowHeaders: ['content-type', 'authorization'] }));
api.use('*', async (c, next) => {
  await next();
  if (c.req.method === 'GET' && !c.res.headers.get('cache-control')) {
    c.res.headers.set('cache-control', 'public, max-age=5, stale-while-revalidate=30');
  }
});

api.onError((err, c) => {
  console.error('[v1]', err);
  return c.json({ error: 'internal_error' }, 500);
});

api.get('/health', (c) => c.json({ ok: true }));
/** Deployment check: which settings are missing (names only) and whether the database answers. No secrets. */
api.get('/health/setup', async (c) => {
  const problems = configProblems();
  let database = 'not checked';
  if (process.env.DATABASE_URL) {
    try {
      await Promise.race([sql`select 1 from admin_users limit 1`, new Promise((_, rej) => setTimeout(() => rej(new Error('timed out after 8 s')), 8000))]);
      database = 'ok';
    } catch (e) {
      const err = e as { code?: string; message?: string };
      database = `error${err.code ? ` ${err.code}` : ''}: ${String(err.message ?? '').replace(/postgres(ql)?:\/\/\S+/g, '[url]').slice(0, 160)}`;
    }
  }
  c.header('cache-control', 'no-store');
  return c.json({ ok: problems.length === 0 && database === 'ok', problems, database });
});

// Customer accounts and orders (sign-in, profile, place / cancel / return orders)
registerCustomerRoutes(api);
// Public page behind the app's Share button
registerShareRoutes(api);

/** Cheap check the app does on foreground / every 30 s as a polling fallback. */
api.get('/version', async (c) => c.json({ catalogVersion: await catalogVersion() }));

api.get('/catalog', async (c) => {
  const since = c.req.query('updated_since');
  const updatedSince = since ? new Date(since) : undefined;
  if (updatedSince && isNaN(updatedSince.getTime())) return c.json({ error: 'bad updated_since' }, 400);
  const [version, ids, allIds, taxonomy] = await Promise.all([
    catalogVersion(),
    liveProductIds({ updatedSince }),
    updatedSince ? liveProductIds() : Promise.resolve(null),
    publicTaxonomy(),
  ]);
  const products = await appProductsByIds(ids);
  let liveIds: string[] | undefined;
  if (allIds) {
    const { sql } = await import('../db');
    const rows = await sql`select slug from live_products where id = any(${allIds}::uuid[])`;
    liveIds = rows.map((r) => r.slug as string);
  }
  return c.json({
    catalogVersion: version,
    generatedAt: new Date().toISOString(),
    products,
    // with updated_since: every live slug, so the app can drop products that were unpublished
    liveIds: liveIds ?? products.map((p) => p.id),
    ...taxonomy,
  });
});

api.get('/products/:slug', async (c) => {
  const ids = await liveProductIds({ slug: c.req.param('slug') });
  if (!ids.length) return c.json({ error: 'not_found' }, 404);
  const [product] = await appProductsByIds(ids);
  const related = product.relatedIds.length
    ? await appProductsByIds(await (async () => {
        const { sql } = await import('../db');
        const rows = await sql`select id from live_products where slug = any(${product.relatedIds}::text[])`;
        return rows.map((r) => r.id as string);
      })())
    : [];
  const reviews = await publicReviews(ids[0], 20);
  return c.json({ product, related, reviews });
});

api.get('/products/:slug/reviews', async (c) => {
  const ids = await liveProductIds({ slug: c.req.param('slug') });
  if (!ids.length) return c.json({ error: 'not_found' }, 404);
  const offset = Math.max(0, Number(c.req.query('offset') ?? 0) || 0);
  const limit = Math.min(50, Math.max(1, Number(c.req.query('limit') ?? 20) || 20));
  return c.json({ reviews: await publicReviews(ids[0], limit, offset) });
});

const reviewBody = z.object({
  author: z.string().trim().min(1).max(80),
  city: z.string().trim().max(80).optional(),
  size: z.string().trim().max(20).optional(),
  shade: z.string().trim().max(60).optional(),
  rating: z.number().int().min(1).max(5),
  headline: z.string().trim().max(140).optional(),
  text: z.string().trim().min(20).max(4000),
  recommends: z.boolean().optional(),
  dimensions: z.array(z.string().trim().max(40)).max(10).optional(),
});
/** Review from the app. Saved as 'pending' and unverified; the app shows it only after an admin approves it. */
api.post('/products/:slug/reviews', async (c) => {
  const ids = await liveProductIds({ slug: c.req.param('slug') });
  if (!ids.length) return c.json({ error: 'not_found' }, 404);
  const parsed = reviewBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400);
  const id = await submitReview(ids[0], parsed.data);
  return c.json({ ok: true, id, status: 'pending' }, 201);
});

api.get('/pages/:page', async (c) => {
  const page = c.req.param('page');
  if (!(PAGES as readonly string[]).includes(page)) return c.json({ error: 'unknown_page', pages: PAGES }, 404);
  return c.json(await pageSections(page));
});

api.get('/coupons', async (c) => c.json({ coupons: await activeCoupons() }));
api.get('/settings', async (c) => c.json(await publicSettings()));
api.get('/notifications', async (c) => c.json({ notifications: await publicNotifications(c.req.query('audience')) }));

const pushTokenBody = z.object({
  token: z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[.+\]$/, 'Expected an Expo push token'),
  platform: z.enum(['ios', 'android', 'web']).optional(),
  department: z.enum(['women', 'men', 'kids', 'all']).optional(),
});
api.post('/push-tokens', async (c) => {
  const parsed = pushTokenBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400);
  await registerPushToken(parsed.data);
  return c.json({ ok: true });
});

/**
 * Live updates: Server-Sent Events. Emits `version` whenever catalog_version changes (checked every 3 s),
 * so an open app sees admin changes within ~5 s. Connections close after 5 minutes; EventSource reconnects.
 * Portable: no Supabase Realtime dependency (on AWS this can stay as is, or move to API Gateway WebSockets).
 */
api.get('/live', (c) => {
  c.header('cache-control', 'no-store');
  return streamSSE(c, async (stream) => {
    let last = -1;
    const started = Date.now();
    while (!stream.aborted && Date.now() - started < 5 * 60 * 1000) {
      const v = await catalogVersion();
      if (v !== last) {
        await stream.writeSSE({ event: 'version', data: JSON.stringify({ catalogVersion: v }) });
        last = v;
      }
      await stream.sleep(3000);
    }
  });
});

/** Scheduled publish / unpublish / notification sends. Call every minute (Vercel Cron, EventBridge, crontab). */
api.post('/jobs/tick', async (c) => {
  const secret = process.env.CRON_SECRET;
  const given = c.req.header('authorization')?.replace(/^Bearer /, '');
  if (!secret || given !== secret) return c.json({ error: 'unauthorized' }, 401);
  return c.json(await runScheduledJobs());
});
api.get('/jobs/tick', async (c) => {
  // Vercel Cron sends GET with `Authorization: Bearer $CRON_SECRET`
  const secret = process.env.CRON_SECRET;
  const given = c.req.header('authorization')?.replace(/^Bearer /, '');
  if (!secret || given !== secret) return c.json({ error: 'unauthorized' }, 401);
  return c.json(await runScheduledJobs());
});
