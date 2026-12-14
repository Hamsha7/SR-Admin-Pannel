/**
 * Integration tests against a real Postgres (skipped when TEST_DATABASE_URL is not set).
 * Run: TEST_DATABASE_URL=postgres://... npm test   (the database must be migrated and seeded)
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d('catalog rules (database)', () => {
  let sql: any, repo: typeof import('@/server/repo/products'), read: typeof import('@/server/repo/catalog-read'), pub: typeof import('@/server/repo/public-content');
  const owner = { id: '00000000-0000-4000-8000-0000000000aa', email: 'test-owner@example.com', role: 'owner' as const };
  const editor = { id: '00000000-0000-4000-8000-0000000000bb', email: 'test-content@example.com', role: 'content_editor' as const };
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.STORAGE_PROVIDER = 'local';
    ({ sql } = await import('@/server/db'));
    repo = await import('@/server/repo/products');
    read = await import('@/server/repo/catalog-read');
    pub = await import('@/server/repo/public-content');
  });
  afterAll(async () => sql?.end());

  const liveSlugs = async () => {
    const ids = await read.liveProductIds();
    return (await pub.appProductsByIds(ids)).map((p) => p.id);
  };

  it('toggling Active off removes a product from the app; on brings it back', async () => {
    const [p] = await sql`select id, slug from live_products order by slug limit 1`;
    await repo.bulkUpdate([p.id], 'deactivate', owner);
    expect(await liveSlugs()).not.toContain(p.slug);
    await repo.bulkUpdate([p.id], 'activate', owner);
    expect(await liveSlugs()).toContain(p.slug);
  });

  it('a content editor cannot change prices', async () => {
    const [p] = await sql`select id from live_products order by slug limit 1`;
    const data = (await repo.getProductForEdit(p.id))!;
    await expect(repo.saveProduct({ ...data.input, price: data.input.price - 1 }, editor, 'draft')).rejects.toThrow(/price/i);
  });

  it('publishing a product with no images is blocked', async () => {
    const [p] = await sql`select id from products where style_code = 'SR-BRA-001'`; // Sheet sample, seeded without photos
    const data = (await repo.getProductForEdit(p.id))!;
    await expect(repo.saveProduct(data.input, owner, 'publish')).rejects.toBeInstanceOf(repo.PublishBlockedError);
  });

  it('every change bumps catalog_version', async () => {
    const before = await read.catalogVersion();
    const [p] = await sql`select id from products limit 1`;
    await sql`update products set sort_weight = sort_weight where id = ${p.id}`;
    expect(await read.catalogVersion()).toBeGreaterThan(before);
  });

  it('New In rail follows the is_new flag', async () => {
    const ids = await pub.resolveRail({ flag: 'is_new', limit: 40 });
    const rows = await sql`select bool_and(is_new) as all_new from products where id = any(${ids}::uuid[])`;
    expect(rows[0].allNew).toBe(true);
  });

  it('an already-live, incomplete product can still be edited without making it worse', async () => {
    const [p] = await sql`select id from live_products where slug = 'savannah-lace-bra'`;
    const data = (await repo.getProductForEdit(p.id))!;
    await expect(repo.saveProduct({ ...data.input, sortWeight: 5 }, owner, 'draft')).resolves.toMatchObject({ status: 'published' });
    await expect(repo.saveProduct({ ...data.input, fabricType: '' }, owner, 'draft')).rejects.toBeInstanceOf(repo.PublishBlockedError);
  });

  it('product page text is saved and served as Atelier Specifications', async () => {
    const [p] = await sql`select id, slug from live_products where slug = 'onyx-balcony-bra'`;
    const data = (await repo.getProductForEdit(p.id))!;
    await repo.saveProduct({ ...data.input, fabricStory: 'Woven in Lyon.', careRituals: 'Hand wash cold.', extraSections: [{ title: 'Gift', body: 'Boxed.' }] }, owner, 'draft');
    const [app] = await pub.appProductsByIds([p.id]);
    expect(app.specifications.map((s) => s.title)).toEqual([
      'Atelier Description & Design Notes', 'Fabric, Traceability & Craft', 'Preservation & Care Rituals', 'Complimentary Delivery & Doorstep Fitting', 'Gift',
    ]);
    expect(app.careRituals).toBe('Hand wash cold.');
  });

  it('reviews add to the imported rating, and deleting a product removes it from the app', async () => {
    const ops = await import('@/server/repo/ops');
    const [p] = await sql`select id, slug, base_rating, base_review_count from live_products where slug = 'onyx-balcony-bra'`;
    const id = await ops.saveReview(null, { productId: p.id, authorName: 'T', city: null, size: null, shade: null, rating: 1, headline: null, text: 'meh', verified: false, status: 'approved', adminReply: null }, owner);
    const [after] = await sql`select review_count from products where id = ${p.id}`;
    expect(after.reviewCount).toBe(p.baseReviewCount + 1);
    await ops.deleteReview(id, owner);
    const { duplicateProduct } = repo;
    const copy = await duplicateProduct(p.id, owner);
    await repo.deleteProducts([copy.id], owner);
    const [gone] = await sql`select count(*)::int as n from products where id = ${copy.id}`;
    expect(gone.n).toBe(0);
  });
});
