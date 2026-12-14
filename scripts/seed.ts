/**
 * Seeds a DEV database: reference data (Sheet 2.2), the app's 30 products, the 3 Sheet samples (as drafts),
 * app page sections, coupons, store settings, demo notifications/reviews/orders.
 *
 *   npm run db:seed                       # data only (images become "needs photo" placeholders)
 *   npm run db:seed -- --assets "<app>/src/assets/images"   # also uploads the app's PNGs to storage
 *   npm run db:seed -- --reset            # wipe catalog/CMS tables first (dev only!)
 *
 * The app folder is only READ. Product data comes from db/seed/catalog-products.json, produced by
 * scripts/extract-catalog.ts from the app's src/data/catalog.ts.
 */
import './_env';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { sql } from '../src/server/db';
import { CATEGORIES, RETURN_RULES, SAMPLE_PRODUCTS, SIZE_SYSTEMS } from '../db/seed/reference';
import { colorCode, dedupeSkus, generateSku, nextStyleCode, sizeCode, styleInitials } from '../src/shared/generators';

const APP_FABRIC_TEXT = 'Woven in Como and Lyon under OEKO-TEX 100 standards. Hypoallergenic brushed-gold hardware with triple-hook plush back closure.';
const APP_CARE_TEXT = 'Hand wash in cold water using silk-safe pH-neutral cleanser. Dry flat away from direct sunlight; never wring delicate Chantilly lace.';

const args = process.argv.slice(2);
const assetsDir = args.includes('--assets') ? args[args.indexOf('--assets') + 1] : undefined;
const reset = args.includes('--reset');
if (process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'prod') throw new Error('Refusing to seed a production environment.');

const catalog = JSON.parse(readFileSync('db/seed/catalog-products.json', 'utf8'));

/** Images.pdHeroModel -> pd_hero_model.png */
const imageFile = (ref: string) => ref.replace('@image:', '').replace(/([a-z])([A-Z0-9])/g, '$1_$2').replace(/([0-9])([A-Z])/g, '$1_$2').toLowerCase() + '.png';

function pngSize(buf: Buffer) {
  if (buf.length > 24 && buf.toString('ascii', 1, 4) === 'PNG') return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  return { width: null, height: null };
}

let storageImpl: Awaited<ReturnType<typeof loadStorage>> | null = null;
async function loadStorage() {
  const { storage } = await import('../src/providers');
  const s = storage();
  await s.ensureBuckets();
  return s;
}

const mediaCache = new Map<string, string>();
async function mediaFor(ref: string, bucket: 'product-images' | 'cms-media', folder: string): Promise<string> {
  const file = imageFile(ref);
  const key = `${folder}/${file}`;
  const cacheKey = `${bucket}/${key}`;
  if (mediaCache.has(cacheKey)) return mediaCache.get(cacheKey)!;
  let width: number | null = null, height: number | null = null, size: number | null = null, needsPhoto = true;
  const local = assetsDir ? path.join(assetsDir, file) : null;
  if (local && existsSync(local) && file !== 'image_placeholder.png') {
    const buf = readFileSync(local);
    ({ width, height } = pngSize(buf));
    size = buf.length;
    storageImpl ??= await loadStorage();
    await storageImpl.putObject(bucket, key, new Uint8Array(buf), 'image/png');
    needsPhoto = false;
  }
  const [row] = await sql`
    insert into media (kind, bucket, path, mime, size_bytes, width, height, needs_photo, original_name, tags, alt_text)
    values ('image', ${bucket}, ${key}, 'image/png', ${size}, ${width}, ${height}, ${needsPhoto}, ${file}, ${['seed']}, ${file.replace('.png', '').replace(/_/g, ' ')})
    on conflict (bucket, path) do update set needs_photo = excluded.needs_photo, width = excluded.width, height = excluded.height, size_bytes = excluded.size_bytes
    returning id`;
  mediaCache.set(cacheKey, row.id as string);
  return row.id as string;
}

async function main() {
  if (reset) {
    console.log('Resetting catalog, CMS and ops tables…');
    await sql`truncate product_relations, product_media, product_attributes, stock_movements, product_variants, product_colors,
              offer_products, offers, video_placements, page_sections, collections, notifications, reviews, return_requests, order_items, orders,
              customers, products, attribute_definitions, garment_types, categories, size_systems, return_rules, departments, brands,
              coupons, media, push_tokens restart identity cascade`;
  }

  // departments
  const deptIds: Record<string, string> = {};
  for (const [i, [key, label]] of [['women', 'Women'], ['men', 'Men'], ['kids', 'Kids']].entries()) {
    const [r] = await sql`insert into departments (key, label, sort_order) values (${key}, ${label}, ${i})
                          on conflict (key) do update set label = excluded.label returning id`;
    deptIds[key] = r.id;
  }
  // size systems
  const sizeIds: Record<string, string> = {};
  for (const s of SIZE_SYSTEMS) {
    const [r] = await sql`insert into size_systems (name, label, sizes) values (${s.name}, ${s.label}, ${s.sizes})
                          on conflict (name) do update set sizes = excluded.sizes, label = excluded.label returning id`;
    sizeIds[s.name] = r.id;
  }
  // return rules
  const ruleIds: Record<string, string> = {};
  for (const [i, r] of RETURN_RULES.entries()) {
    const [row] = await sql`insert into return_rules (label, type, window_days, exchange_allowed, customer_text, sort_order)
      values (${r.label}, ${r.type}, ${r.windowDays}, ${r.exchangeAllowed}, ${r.customerText}, ${i})
      on conflict (label) do update set customer_text = excluded.customer_text returning id`;
    ruleIds[r.key] = row.id;
  }
  // categories, garment types, attributes
  const catIds: Record<string, string> = {};
  const gtIds: Record<string, string> = {}; // `${cat}|${label}` and `${cat}|sub:${app_subcategory}`
  const attrIds: Record<string, string> = {}; // `${cat}|${key}`
  for (const [i, c] of CATEGORIES.entries()) {
    const [row] = await sql`insert into categories (department_id, key, label, app_category_key, style_prefix, size_system_id, default_return_rule_id, sort_order)
      values (${deptIds[c.dept]}, ${c.key}, ${c.label}, ${c.app}, ${c.prefix}, ${sizeIds[c.sizeSystem]}, ${ruleIds[c.returnRule]}, ${i})
      on conflict (key) do update set label = excluded.label returning id`;
    catIds[c.key] = row.id;
    for (const [j, [label, sub]] of c.garmentTypes.entries()) {
      const [g] = await sql`insert into garment_types (category_id, label, app_subcategory, sort_order) values (${row.id}, ${label}, ${sub}, ${j})
                            on conflict (category_id, label) do update set app_subcategory = excluded.app_subcategory returning id`;
      gtIds[`${c.key}|${label}`] = g.id;
      gtIds[`${c.key}|sub:${sub}`] ??= g.id;
    }
    for (const [j, a] of c.attrs.entries()) {
      const [ad] = await sql`insert into attribute_definitions (category_id, key, label, input_type, options, required, sort_order)
        values (${row.id}, ${a.key}, ${a.label}, ${a.inputType}, ${a.options ?? []}, ${a.required ?? false}, ${j})
        on conflict (category_id, key) do update set options = excluded.options returning id`;
      attrIds[`${c.key}|${a.key}`] = ad.id;
    }
  }
  const catByApp = (app: string) => CATEGORIES.find((c) => c.app === app)!;

  // brands
  const brandNames = new Set<string>(['Saint Roman Atelier', 'Noir Couture', 'T-Shirt & Seamless']);
  for (const p of catalog.products) brandNames.add(titleCase(p.brand));
  for (const [i, b] of [...brandNames].entries()) await sql`insert into brands (name, sort_order) values (${b}, ${i}) on conflict (name) do nothing`;

  // ---------- the app's 30 products ----------
  const takenSkus = new Set((await sql`select sku from product_variants`).map((r) => r.sku as string));
  const codes = (await sql`select style_code from products`).map((r) => r.styleCode as string);
  let created = 0;
  for (const p of catalog.products) {
    const [exists] = await sql`select id from products where slug = ${p.id}`;
    if (exists) continue;
    const cat = catByApp(p.category);
    const styleCode = nextStyleCode(cat.prefix, codes);
    codes.push(styleCode);
    let gt = gtIds[`${cat.key}|sub:${p.subcategory}`];
    if (!gt) {
      const [g] = await sql`insert into garment_types (category_id, label, app_subcategory, sort_order) values (${catIds[cat.key]}, ${p.subcategory}, ${p.subcategory}, 99)
                            on conflict (category_id, label) do update set app_subcategory = excluded.app_subcategory returning id`;
      gt = gtIds[`${cat.key}|sub:${p.subcategory}`] = g.id;
    }
    // Sizes the category's size system doesn't know become custom sizes (e.g. bralette XS–L in a band+cup category).
    const known = new Set(SIZE_SYSTEMS.find((s) => s.name === cat.sizeSystem)!.sizes);
    const customSizes = (p.sizes as string[]).filter((s) => !known.has(s));
    const mrp = p.originalPrice ?? p.price; // MRP is required; equal to price when the app had no strike-through
    const [prod] = await sql`insert into products ${sql({
      styleCode, slug: p.id, brand: titleCase(p.brand), title: p.title, subtitle: p.subtitle ?? null,
      departmentId: deptIds[p.department], categoryId: catIds[cat.key], garmentTypeId: gt,
      description: p.description, fabricType: p.fabric, compositionCare: '', highlights: (p.highlights ?? []).slice(0, 8),
      // The app shows these two texts on every product today; keep them only where they are true (bras).
      fabricStory: cat.key === 'bras' ? APP_FABRIC_TEXT : '', careRituals: cat.key === 'bras' ? APP_CARE_TEXT : '',
      price: p.price, mrp, discountOverride: p.discountPercent && p.discountPercent !== Math.round(((mrp - p.price) / mrp) * 100) ? p.discountPercent : null,
      badgeText: p.badge ?? null, badgeTone: p.badgeTone ?? null, returnRuleId: ruleIds[cat.returnRule],
      sizes: p.sizes, customSizes, popularSize: p.popularSize ?? null, searchTags: [p.subcategory, p.fabric].filter(Boolean),
      isActive: true, isNew: !!p.isNew, isFeatured: false, isBestseller: !!p.isBestseller, isOffer: !!p.isOffer,
      status: 'published', publishAt: new Date().toISOString(),
      ratingAvg: p.rating, reviewCount: p.reviewCount, baseRating: p.rating ?? 0, baseReviewCount: p.reviewCount ?? 0, recommendPercent: p.recommendPercent ?? null,
    } as any)} returning id`;
    const colorIds: string[] = [];
    for (const [i, c] of (p.colors as { name: string; hex: string }[]).entries()) {
      const [cr] = await sql`insert into product_colors (product_id, name, hex, sort_order, is_default) values (${prod.id}, ${c.name}, ${c.hex.toUpperCase()}, ${i}, ${i === 0}) returning id`;
      colorIds.push(cr.id);
    }
    // variants: stock 10 each; if the app showed "only N left", the default colour gets N
    const rawSkus: string[] = [];
    const rows: { colorId: string; size: string; qty: number }[] = [];
    (p.colors as { name: string }[]).forEach((c, ci) => {
      for (const s of p.sizes as string[]) {
        rawSkus.push(generateSku(cat.prefix, p.title, c.name, s));
        rows.push({ colorId: colorIds[ci], size: s, qty: p.stockLeft && ci === 0 ? p.stockLeft : 10 });
      }
    });
    const skus = dedupeSkus(rawSkus, takenSkus);
    skus.forEach((s) => takenSkus.add(s));
    for (const [i, r] of rows.entries()) {
      const [v] = await sql`insert into product_variants (product_id, color_id, size, sku, stock_qty) values (${prod.id}, ${r.colorId}, ${r.size}, ${skus[i]}, ${r.qty}) returning id`;
      await sql`insert into stock_movements (variant_id, sku, old_qty, new_qty, reason) values (${v.id}, ${skus[i]}, null, ${r.qty}, 'seed')`;
    }
    // media: main image -> default colour; gallery extras -> detail shots
    const mainId = await mediaFor(p.image, 'product-images', `products/${p.id}`);
    await sql`insert into product_media (product_id, media_id, color_id, kind, role, sort_order) values (${prod.id}, ${mainId}, ${colorIds[0]}, 'image', 'main', 0)`;
    for (const [i, g] of ((p.gallery ?? []) as string[]).entries()) {
      if (g === p.image) continue;
      const mid = await mediaFor(g, 'product-images', `products/${p.id}`);
      await sql`insert into product_media (product_id, media_id, color_id, kind, role, sort_order) values (${prod.id}, ${mid}, ${colorIds[0]}, 'image', 'detail', ${i + 1})`;
    }
    created++;
  }
  console.log(`Products from the app: ${created} created (${catalog.products.length} in catalog.ts).`);

  // ---------- Sheet sample products (drafts: they need photos before publishing) ----------
  for (const s of SAMPLE_PRODUCTS) {
    const [exists] = await sql`select id from products where style_code = ${s.styleCode} or slug = ${s.slug}`;
    if (exists) continue;
    const cat = CATEGORIES.find((c) => c.key === s.category)!;
    const [prod] = await sql`insert into products ${sql({
      styleCode: s.styleCode, slug: s.slug, brand: 'Saint Roman Atelier', title: s.title, subtitle: s.subtitle,
      departmentId: deptIds[cat.dept], categoryId: catIds[cat.key], garmentTypeId: gtIds[`${cat.key}|${s.garmentType}`],
      description: s.description, fabricType: s.fabric, compositionCare: s.care, highlights: s.highlights, careRituals: s.care,
      price: s.price, mrp: s.mrp, returnRuleId: ruleIds[s.returnRule], sizes: s.sizes, popularSize: s.popularSize,
      isActive: true, isNew: !!(s.flags as any).isNew, isFeatured: !!(s.flags as any).isFeatured, isBestseller: !!(s.flags as any).isBestseller,
      status: 'draft', searchTags: [s.garmentType],
    } as any)} returning id`;
    const colorIds: string[] = [];
    for (const [i, [name, hex]] of s.colors.entries()) {
      const [cr] = await sql`insert into product_colors (product_id, name, hex, sort_order, is_default) values (${prod.id}, ${name}, ${hex}, ${i}, ${i === 0}) returning id`;
      colorIds.push(cr.id);
    }
    for (const [ci, [name]] of s.colors.entries()) {
      for (const size of s.sizes) {
        let sku = `SR-${cat.prefix}-${styleInitials(s.title)}-${colorCode(name)}-${sizeCode(size)}`;
        // keep the Sheet's exact sample SKU for its variant
        const [sampleSku, sampleQty] = s.sampleSku as [string, number];
        const isSample = sampleSku.endsWith(`-${sizeCode(size)}`) && ((name === 'Champagne' && sampleSku.includes('-CHP-')) || (name === 'Noir' && sampleSku.includes('-NOI-')));
        if (isSample) sku = sampleSku;
        if (takenSkus.has(sku)) sku = dedupeSkus([sku], takenSkus)[0];
        takenSkus.add(sku);
        await sql`insert into product_variants (product_id, color_id, size, sku, stock_qty) values (${prod.id}, ${colorIds[ci]}, ${size}, ${sku}, ${isSample ? sampleQty : 10})`;
      }
    }
    for (const [key, value] of Object.entries(s.attrs)) {
      await sql`insert into product_attributes (product_id, attribute_definition_id, value) values (${prod.id}, ${attrIds[`${cat.key}|${key}`]}, ${sql.json(value)})`;
    }
  }
  console.log('Sheet sample products: seeded as drafts (add photos, then publish).');

  await seedPages();
  await seedPromotionsAndOps();
  console.log('Done. Catalog version:', (await sql`select value from app_meta where key = 'catalog_version'`)[0].value);
  await sql.end();
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/(^|[\s&•-]+)(\p{L})/gu, (_m, a, b) => a + b.toUpperCase()).replace(/\bPrivé\b/i, 'Privé');
}

async function seedPages() {
  const [{ n }] = await sql`select count(*)::int as n from page_sections`;
  if (n) {
    console.log('Page sections already exist, skipping.');
    return;
  }
  const img = (ref: string) => mediaFor(ref, 'cms-media', 'pages');
  const cat = (category: string, title: string) => ({ type: 'category', category, title });
  const prod = (productId: string) => ({ type: 'product', productId });
  const S: any[] = [];
  const add = (page: string, sectionType: string, o: Record<string, any> = {}) => S.push({ page, sectionType, ...o });

  // Home
  add('home', 'story', { title: 'OFFERS', target: { type: 'offers' } });
  add('home', 'story', { title: "WINTER '26", image: '@image:storyWinter', target: cat('all', "Winter '26") });
  add('home', 'story', { title: 'SILK ATELIER', image: '@image:storySilk', target: cat('nightwear', 'Silk Atelier') });
  add('home', 'story', { title: 'COUTURE', image: '@image:storyCouture', target: cat('bras', 'Couture') });
  add('home', 'story', { title: 'NEW IN', image: '@image:storyNewin', target: { type: 'screen', screen: 'NewIn' } });
  add('home', 'hero', { title: 'The Mulberry Edit', image: '@image:homeHeroMulberry', target: cat('nightwear', 'Mulberry Silk') });
  add('home', 'video_reel', { title: 'Featured Video', isActive: false });
  add('home', 'banner', { title: 'Autumn Sleepwear', image: '@image:homeAutumnSleepwear', target: cat('nightwear', 'Sleepwear & Robes') });
  add('home', 'split_banner', { title: 'Women • Bridal', image: '@image:homeWomenBridal', target: cat('bras', 'Bridal') });
  add('home', 'split_banner', { title: 'Men • Lounge', image: '@image:homeMenLounge', target: cat('men', 'Men Lounge') });
  add('home', 'banner', { title: 'Autumn Lace', image: '@image:homeAutumnLace', target: cat('bras', 'Autumn Lace') });
  add('home', 'product_rail', { title: 'Pure Silk & Delicate Lace Inners', subtitle: 'ATELIER INTIMATES', ctaLabel: 'VIEW ALL', productQuery: { category: 'bras', limit: 4 }, target: cat('bras', 'Atelier Intimates') });
  add('home', 'gifting', { title: 'The Gifting Edit', image: '@image:homeGiftingEdit', target: cat('all', 'Gifting Edit') });
  // Explore
  add('explore', 'hero', { title: 'Explore the Atelier', image: '@image:exploreHero', target: cat('all', 'Explore') });
  add('explore', 'banner', { title: 'Just Dropped', image: '@image:exploreJustDropped', target: { type: 'screen', screen: 'NewIn' } });
  add('explore', 'banner', { title: 'Bestsellers', image: '@image:exploreBestseller', target: cat('bras', 'Bestsellers') });
  add('explore', 'banner', { title: 'Seasonal Edit', image: '@image:exploreSeasonalEdit', target: cat('all', 'Seasonal Edit') });
  add('explore', 'product_rail', { title: 'Trending Now', productQuery: { flag: 'is_bestseller', limit: 8 } });
  add('explore', 'banner', { title: 'Silk Essentials', image: '@image:exploreSilkEssentials', target: cat('nightwear', 'Silk Essentials') });
  add('explore', 'product_rail', { title: 'Back in Stock', productQuery: { flag: 'back_in_stock', limit: 8 }, target: cat('all', 'Back in Stock') });
  add('explore', 'banner', { title: 'The Riviera Ensemble', image: '@image:exploreRivieraEnsemble', target: cat('all', 'Riviera Ensemble') });
  // New In
  add('new_in', 'hero', { title: 'Champagne Mulberry Slip', image: '@image:exploreHero', target: prod('champagne-mulberry-slip') });
  add('new_in', 'video_reel', { title: 'New In video reel', isActive: false });
  add('new_in', 'product_rail', { title: 'New & Noteworthy', productQuery: { flag: 'is_new', limit: 4 }, target: cat('all', 'New In') });
  // Offers
  add('offers', 'hero', { title: 'Emerald Spotlight', image: '@image:offerSpotlightEmerald', target: prod('mulberry-silk-slip') });
  for (const chip of ["TODAY'S OFFERS", 'WOMEN', 'INNERWEAR']) add('offers', 'filter_chip', { title: chip });
  add('offers', 'countdown', { title: 'Offer ends in', isActive: false });
  add('offers', 'video_reel', { title: 'Seasonal Offer video', isActive: false });
  add('offers', 'product_rail', { title: 'Atelier Offers', productQuery: { flag: 'is_offer', limit: 12 }, target: { type: 'offers' } });
  // Women
  add('women', 'hero', { title: 'Silk Dresses', image: '@image:womenHero', target: cat('nightwear', 'Silk Dresses') });
  for (const [t, sub, im, c] of [['SILK SLIPS', 'ATELIER', 'prodMulberrySlip', 'all'], ['BRAS', '& INTIMATES', 'prodSavannahLaceBra', 'bras'], ['NIGHTWEAR', 'SILK SATIN', 'womenProdIvoryPajama', 'nightwear'], ['KIMONO', '& ROBES', 'prodAuraKimonoRobe', 'nightwear']])
    add('women', 'circle', { title: t, subtitle: sub, image: `@image:${im}`, target: cat(c, t) });
  for (const [t, im, c] of [['Bras', 'womenCatBras', 'bras'], ['Panties', 'womenCatPanties', 'panties'], ['Shapewear', 'womenCatShapewear', 'panties'], ['Silk Slip Dresses', 'womenCatSlipDresses', 'nightwear'], ['Nightwear', 'womenCatNightwear', 'nightwear'], ['Loungewear', 'womenCatLoungewear', 'nightwear'], ['Activewear', 'womenCatActivewear', 'bras'], ['Slips', 'womenCatSlips', 'nightwear']])
    add('women', 'category_tile', { title: t, image: `@image:${im}`, target: cat(c, t) });
  add('women', 'product_rail', { title: 'Most Loved', productQuery: { flag: 'is_bestseller', department: 'women', limit: 8 }, target: cat('bras', 'Bras') });
  // Men
  add('men', 'hero', { title: "Men's Atelier", image: '@image:menHero', target: cat('men', "Men's Atelier") });
  for (const [t, sub, im] of [['SHIRTS', 'BESPOKE TAILORING', 'menProdOxfordShirt'], ['INNERWEAR', 'SECOND-SKIN COMFORT', 'menProdModalBoxers'], ['NIGHTWEAR', 'MULBERRY SILK', 'prodMenSilkPajamaShirt'], ['TROUSERS', 'MODERN CUT', 'menProdSlimTrousers']])
    add('men', 'highlight', { title: t, subtitle: sub, image: `@image:${im}`, target: cat('men', t) });
  for (const [t, im] of [['Shirts', 'menCatShirts'], ['T-Shirts', 'menCatTshirts'], ['Trousers', 'menCatTrousers'], ['Innerwear', 'menCatInnerwear'], ['Jeans', 'menCatJeans'], ['Nightwear', 'menCatNightwear'], ['Loungewear', 'menCatLoungewear'], ['Activewear', 'menCatActivewear']])
    add('men', 'category_tile', { title: t, image: `@image:${im}`, target: cat('men', t) });
  add('men', 'product_rail', { title: "Men's Collection", productQuery: { department: 'men', limit: 8 }, target: cat('men', "Men's Collection") });
  // Kids
  for (const [t, sub] of [['Heirloom cashmere', 'Soft layers for little adventures'], ['Silk & cotton sleepwear', 'Considered comfort, day to night'], ['Everyday essentials', 'Beautifully simple foundations'], ['Gifting for little ones', 'Thoughtful pieces to treasure']])
    add('kids', 'edit_list', { title: t, subtitle: sub, target: cat('kids', t) });

  const order: Record<string, number> = {};
  for (const s of S) {
    const mediaId = s.image ? await img(s.image) : null;
    order[s.page] = (order[s.page] ?? -1) + 1;
    await sql`insert into page_sections ${sql({
      page: s.page, sectionType: s.sectionType, title: s.title ?? null, subtitle: s.subtitle ?? null, ctaLabel: s.ctaLabel ?? null,
      mediaId, target: s.target ? sql.json(s.target) : null, productQuery: s.productQuery ? sql.json(s.productQuery) : null,
      sortOrder: order[s.page], isActive: s.isActive ?? true,
    } as any)}`;
  }
  // category banners
  for (const [key, ref] of [['bras', 'womenCatBras'], ['panties', 'pantiesBanner'], ['silk-slips', 'womenCatSlipDresses'], ['nightwear', 'womenCatNightwear'], ['loungewear', 'womenCatLoungewear'], ['men-shirts', 'menCatShirts'], ['men-trousers', 'menCatTrousers'], ['men-innerwear', 'menCatInnerwear']]) {
    const id = await img(`@image:${ref}`);
    await sql`update categories set banner_media_id = ${id} where key = ${key} and banner_media_id is null`;
  }
  console.log(`Page sections: ${S.length} created.`);
}

async function seedPromotionsAndOps() {
  for (const c of catalog.coupons) {
    await sql`insert into coupons (code, discount_type, amount, percent, discount_text, min_order, description)
      values (${c.code}, ${c.discountPercent ? 'percent' : 'flat'}, ${c.discountAmount}, ${c.discountPercent ?? null}, ${c.discountText}, ${c.minOrder}, ${c.description})
      on conflict (code) do nothing`;
  }
  await sql`update store_settings set delivery_fee_standard = 0, delivery_fee_express = 199, delivery_fee_sameday = 350, gst_percent = 12
            where id = 1 and delivery_fee_express = 0`;

  const [{ n }] = await sql`select count(*)::int as n from notifications`;
  if (!n) {
    for (const x of catalog.notifications) {
      await sql`insert into notifications (category, tag, tag_tone, title, body, audience, send_push, status, sent_at, target)
        values (${x.category}, ${x.tag}, ${x.tagTone}, ${x.title}, ${x.body}, 'all', false, 'sent', now(),
                ${x.targetScreen ? sql.json({ type: 'screen', screen: x.targetScreen }) : null})`;
    }
  }
  const [{ r }] = await sql`select count(*)::int as r from reviews`;
  if (!r) {
    const [p] = await sql`select id from products where slug = 'savannah-plunge-bra'`;
    if (p) {
      for (const x of catalog.reviews) {
        await sql`insert into reviews (product_id, author_name, city, size, shade, rating, headline, text, verified, dimensions, status)
          values (${p.id}, ${x.author}, ${x.city}, ${x.size}, ${x.shade}, ${x.rating}, ${x.headline ?? null}, ${x.text}, ${x.verified}, ${x.dimensions ?? []}, 'approved')`;
      }
    }
  }
  const [{ o }] = await sql`select count(*)::int as o from orders`;
  if (!o) {
    const [cust] = await sql`insert into customers (name, email, tier) values ('Demo Customer', 'demo@example.com', 'HAUTE TIER MEMBER') returning id`;
    for (const x of catalog.orders) {
      const [ord] = await sql`insert into orders ${sql({
        orderNumber: x.id, customerId: cust.id, status: x.status, subtotal: x.subtotal, discount: x.discount, promoCode: x.promoCode ?? null,
        deliveryFee: x.deliveryFee, gstIncluded: x.gstIncluded, total: x.total, paymentMethodLabel: x.paymentMethodLabel,
        transactionId: x.transactionId, address: sql.json({ city: x.address?.city, state: x.address?.state, postalCode: x.address?.postalCode }),
        estimatedArrival: x.estimatedArrival, courierName: x.courierName, awb: x.awb, cancellationReason: x.cancellationReason ?? null,
        refundStage: x.refundStage ?? null, isDemo: true, deliveredAt: x.status === 'DELIVERED' ? new Date(Date.now() - 3 * 86400000).toISOString() : null,
      } as any)} returning id`;
      for (const it of x.items ?? []) {
        const [p] = await sql`select id from products where slug = ${it.productId ?? ''}`;
        const [item] = await sql`insert into order_items (order_id, product_id, product_slug, title, color, size, qty, unit_price)
          values (${ord.id}, ${p?.id ?? null}, ${it.productId ?? null}, ${it.title ?? it.name ?? 'Item'}, ${it.color ?? it.colorName ?? null}, ${it.size ?? null}, ${it.quantity ?? it.qty ?? 1}, ${it.price ?? 0})
          returning id`;
        if (x.status === 'EXCHANGE REQUESTED') {
          await sql`insert into return_requests (order_id, order_item_id, resolution, reason, notes, requested_size)
            values (${ord.id}, ${item.id}, ${x.exchangeResolution ?? 'Exchange'}, ${x.exchangeReason ?? null}, ${x.exchangeNotes ?? null}, ${x.exchangeRequestedSize ?? null})`;
        }
      }
    }
  }
  console.log('Coupons, store settings, demo notifications / reviews / orders: done.');
}

main().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
