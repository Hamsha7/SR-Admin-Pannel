/**
 * Bulk product import from Excel / CSV: one row = one product. Pure functions (no DB), unit-tested in
 * tests/product-import.test.ts. Columns follow the requirements sheet ("fill 1 product (Template)").
 *
 * Matching: a row whose Style Code already exists UPDATES that product (blank cells keep the current value);
 * any other row CREATES a product (blank Style Code = next free code for the category, e.g. SR-BRA-014).
 */
import { productInputSchema, HEX_RE, STYLE_CODE_RE, type ProductInput } from './schemas';
import { generateSku, nextStyleCode, slugify, dedupeSkus } from './generators';
import { MAX_IMAGES_PER_GROUP } from './constants';

export interface ImportColumn {
  key: keyof ImportRow;
  header: string;
  required?: 'new' | 'always';
  help: string;
  example: string;
  width?: number;
}

export interface ImportRow {
  styleCode: string; title: string; subtitle: string; brand: string; department: string; category: string; garmentType: string;
  description: string; highlights: string; fabricType: string; compositionCare: string; fabricStory: string; careRituals: string;
  price: string; mrp: string; badge: string; colors: string; sizes: string; stock: string; popularSize: string; fitSpecs: string;
  returnRule: string; active: string; isNew: string; featured: string; bestseller: string; offer: string; searchTags: string;
  mainPhoto: string; colorPhotos: string; detailPhotos: string; publish: string;
}

export const IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'styleCode', header: 'Style Code', help: 'SR-BRA-001. Existing code = update that product. Blank = new product with the next code.', example: 'SR-BRA-101', width: 14 },
  { key: 'title', header: 'Product Name', required: 'new', help: '3–80 characters', example: 'Chantilly Silk Balconette', width: 28 },
  { key: 'subtitle', header: 'Subtitle', help: 'Short tagline, ≤ 60 characters', example: 'French Lace • Silk-Wrapped Wire', width: 28 },
  { key: 'brand', header: 'Brand', help: 'Blank = Saint Roman Atelier', example: 'Saint Roman Atelier', width: 18 },
  { key: 'department', header: 'Department', required: 'new', help: 'Women / Men / Kids', example: 'Women', width: 11 },
  { key: 'category', header: 'Category', required: 'new', help: 'Category name or key (see the Lists sheet)', example: 'Bras & Bralettes', width: 20 },
  { key: 'garmentType', header: 'Garment Type', required: 'new', help: 'Cloth type within the category (see Lists)', example: 'Balconette Bra', width: 18 },
  { key: 'description', header: 'Description', required: 'new', help: '30–2000 characters', example: 'Handcrafted in limited numbered runs with delicate French Chantilly scallops and a pure Mulberry silk lining.', width: 40 },
  { key: 'highlights', header: 'Bullet Points', help: 'Up to 8, separated by | (each ≤ 60 characters)', example: 'Hand-loomed Calais Lace | 22-Momme Mulberry Silk | Hypoallergenic Wire', width: 36 },
  { key: 'fabricType', header: 'Fabric Type', required: 'new', help: '', example: 'Mulberry Silk & French Lace', width: 24 },
  { key: 'compositionCare', header: 'Material Composition & Care', required: 'new', help: '', example: '78% Mulberry Silk, 22% French Lace. Cold hand wash.', width: 32 },
  { key: 'fabricStory', header: 'Fabric Story', help: 'Optional longer text for "Fabric, Traceability & Craft"', example: '', width: 24 },
  { key: 'careRituals', header: 'Care Rituals', help: 'Optional text for "Preservation & Care Rituals"', example: '', width: 24 },
  { key: 'price', header: 'Selling Price', required: 'new', help: 'Whole rupees, numbers only', example: '4280', width: 12 },
  { key: 'mrp', header: 'MRP', help: 'Blank = same as selling price (no discount)', example: '4950', width: 10 },
  { key: 'badge', header: 'Badge', help: 'Card tag, e.g. NEW IN, 20% OFF', example: 'ATELIER SIGNATURE', width: 16 },
  { key: 'colors', header: 'Colours', required: 'new', help: 'Name #HEX, comma separated. First = default colour.', example: 'Champagne #EDDDC9, Noir #1A1C1A', width: 30 },
  { key: 'sizes', header: 'Sizes', required: 'new', help: 'Comma separated, from the category size list (see Lists)', example: '32B, 34B, 34C, 36C', width: 20 },
  { key: 'stock', header: 'Stock', help: 'One number for every colour/size, or per item: Champagne 34C: 8 | Noir 34C: 5 (others 0)', example: '10', width: 26 },
  { key: 'popularSize', header: 'Popular Size', help: 'Optional, one of the sizes', example: '34C', width: 11 },
  { key: 'fitSpecs', header: 'Fit Specs', help: 'Category attributes: Name: value | Name: value (see Lists)', example: 'Wire Type: Silk-Wrapped | Padding: Unlined | Coverage: Moderate', width: 40 },
  { key: 'returnRule', header: 'Return Rule', help: '7-day / 14-day / Sealed-only / Non-returnable. Blank = category default', example: '7-day', width: 14 },
  { key: 'active', header: 'Active', help: 'Yes / No (blank = Yes)', example: 'Yes', width: 8 },
  { key: 'isNew', header: 'New In', help: 'Yes / No', example: 'Yes', width: 8 },
  { key: 'featured', header: 'Featured', help: 'Yes / No', example: 'No', width: 9 },
  { key: 'bestseller', header: 'Best Seller', help: 'Yes / No', example: 'No', width: 10 },
  { key: 'offer', header: 'On Offer', help: 'Yes / No', example: 'No', width: 9 },
  { key: 'searchTags', header: 'Search Tags', help: 'Comma separated', example: 'bridal, lace, silk', width: 20 },
  { key: 'mainPhoto', header: 'Main Photo URL', help: 'https:// link to a JPG/PNG/WebP (Google Drive: "Anyone with the link")', example: 'https://example.com/balconette-front.jpg', width: 30 },
  { key: 'colorPhotos', header: 'Colour Photo URLs', help: `Colour: url, url | Colour: url (up to ${MAX_IMAGES_PER_GROUP} per colour, in swipe order)`, example: 'Champagne: https://example.com/chp-1.jpg, https://example.com/chp-2.jpg | Noir: https://example.com/noir-1.jpg', width: 40 },
  { key: 'detailPhotos', header: 'Detail Photo URLs', help: `Extra photos for all colours, comma separated (up to ${MAX_IMAGES_PER_GROUP})`, example: '', width: 24 },
  { key: 'publish', header: 'Publish', help: 'Yes = go live if everything required is filled in (otherwise saved as draft). Blank/No = draft', example: 'No', width: 9 },
];

const norm = (s: string) => s.toLowerCase().replace(/colour/g, 'color').replace(/[^a-z0-9]+/g, '');
const HEADER_ALIASES: Record<string, keyof ImportRow> = {};
for (const c of IMPORT_COLUMNS) HEADER_ALIASES[norm(c.header)] = c.key;
Object.assign(HEADER_ALIASES, {
  productid: 'styleCode', productidstylecode: 'styleCode', stylecode: 'styleCode', sku: 'styleCode', name: 'title', productname: 'title',
  subtitleshorttagline: 'subtitle', departmentwhoitsfor: 'department', maincategory: 'category', clothgarmenttype: 'garmentType', clothtype: 'garmentType',
  sellingpriceinr: 'price', price: 'price', mrporiginalpriceinr: 'mrp', mrpinr: 'mrp', cardbadgeoffertag: 'badge', colors: 'colors', colorsnamehexcode: 'colors',
  colours: 'colors', availablesizes: 'sizes', skustockpersizecolor: 'stock', productdescription: 'description', materialcompositioncare: 'compositionCare',
  categoryfitspecs: 'fitSpecs', categoryspecificdetails: 'fitSpecs', returnhygienerule: 'returnRule', searchtags: 'searchTags', searchtagsmatchingitem: 'searchTags',
  mainphotodefaultcolor: 'mainPhoto', mainphoto: 'mainPhoto', colorbasedphotoseachcolor: 'colorPhotos', colourphotos: 'colorPhotos', colorphotourls: 'colorPhotos',
  extradetailphotos: 'detailPhotos', bulletpoints: 'highlights', highlights: 'highlights', newin: 'isNew', bestseller: 'bestseller', onoffer: 'offer',
});

/** Maps a header cell to a column key (tolerates case, spaces, punctuation and the sheet's longer headings). */
export function headerKey(h: string): keyof ImportRow | null {
  return HEADER_ALIASES[norm(h)] ?? null;
}

export interface ImportCtx {
  departments: { id: string; key: string; label: string }[];
  categories: { id: string; key: string; label: string; departmentId: string; stylePrefix: string; defaultReturnRuleId: string | null; sizes: string[] }[];
  garmentTypes: { id: string; categoryId: string; label: string; appSubcategory: string }[];
  attributes: { id: string; categoryId: string; key: string; label: string; inputType: string; options: string[]; required: boolean }[];
  returnRules: { id: string; label: string; type: string; windowDays: number | null }[];
  defaultBrand: string;
  existing: Map<string, ProductInput>; // by style code (upper case)
  takenStyleCodes: Set<string>;
  takenSlugs: Set<string>;
  takenSkus: Set<string>;
}

export interface PhotoPlan {
  main: string | null;
  byColor: Record<string, string[]>;
  detail: string[];
}

export interface ParsedRow {
  rowNumber: number;
  action: 'create' | 'update';
  styleCode: string;
  title: string;
  input: ProductInput | null;
  photos: PhotoPlan;
  publish: boolean;
  errors: string[];
  warnings: string[];
}

const yes = (v: string) => /^(y|yes|true|1|✓|active)$/i.test(v.trim());
const no = (v: string) => /^(n|no|false|0|inactive)$/i.test(v.trim());
const splitList = (v: string, sep: RegExp = /[,\n]/) => v.split(sep).map((s) => s.trim()).filter(Boolean);
const money = (v: string) => {
  const n = Number(v.replace(/inr|rs\.?|₹|,|\s/gi, ''));
  return Number.isFinite(n) ? Math.round(n) : NaN;
};

function findBy<T extends { label: string; key?: string }>(list: T[], v: string): T | undefined {
  const n = norm(v);
  return list.find((x) => norm(x.label) === n || (x.key && norm(x.key) === n)) ?? list.find((x) => norm(x.label).startsWith(n) || n.startsWith(norm(x.label)));
}

function parseColors(v: string, errors: string[]) {
  const out: { name: string; hex: string }[] = [];
  for (const part of splitList(v)) {
    const m = /^(.*?)[\s(]*(#[0-9a-f]{6})\)?$/i.exec(part);
    if (!m || !m[1].trim()) {
      errors.push(`Colour “${part}”: write it as Name #HEX, e.g. Champagne #EDDDC9`);
      continue;
    }
    out.push({ name: m[1].trim().replace(/[:(]+$/, '').trim(), hex: m[2].toUpperCase() });
  }
  return out;
}

function urlList(v: string, label: string, errors: string[]) {
  const urls = splitList(v, /[,\s]+/);
  const bad = urls.filter((u) => !/^https:\/\/\S+$/i.test(u));
  if (bad.length) errors.push(`${label}: only https:// links are allowed (${bad.slice(0, 2).join(', ')})`);
  return urls.filter((u) => /^https:\/\/\S+$/i.test(u));
}

/** Turns one sheet row into a validated ProductInput (without new photos, which are downloaded on import). */
export function parseImportRow(raw: Partial<ImportRow>, rowNumber: number, ctx: ImportCtx): ParsedRow {
  const r = Object.fromEntries(IMPORT_COLUMNS.map((c) => [c.key, String(raw[c.key] ?? '').trim()])) as unknown as ImportRow;
  const errors: string[] = [];
  const warnings: string[] = [];
  const code = r.styleCode.toUpperCase();
  const existing = code ? ctx.existing.get(code) : undefined;
  const action: ParsedRow['action'] = existing ? 'update' : 'create';
  const isNew = !existing;
  const photos: PhotoPlan = { main: null, byColor: {}, detail: [] };
  const result = (input: ProductInput | null): ParsedRow => ({
    rowNumber, action, styleCode: input?.styleCode ?? code, title: input?.title ?? r.title, input: errors.length ? null : input, photos,
    publish: yes(r.publish), errors, warnings,
  });

  if (isNew) {
    for (const c of IMPORT_COLUMNS) if (c.required === 'new' && !r[c.key]) errors.push(`${c.header} is required for a new product`);
    if (code && !STYLE_CODE_RE.test(code)) errors.push(`Style Code “${r.styleCode}” must look like SR-BRA-001`);
  }
  if (errors.length) return result(null);

  const base: ProductInput = existing
    ? structuredClone(existing)
    : ({
        styleCode: '', slug: '', brand: ctx.defaultBrand, title: '', subtitle: undefined, departmentId: '', categoryId: '', garmentTypeId: null,
        description: '', fabricType: '', compositionCare: '', highlights: [], fabricStory: '', careRituals: '', deliveryNote: '', fitNote: '',
        extraSections: [], recommendPercent: null, baseRating: 0, baseReviewCount: 0, searchTags: [], relatedIds: [], price: 0, mrp: 0,
        discountOverride: null, badgeText: undefined, badgeTone: null, colors: [], sizes: [], customSizes: [], popularSize: null, variants: [],
        media: [], videoPlacements: [], attributes: {}, returnRuleId: null, isActive: true, isNew: true, isFeatured: false, isBestseller: false,
        isOffer: false, status: 'draft', publishAt: null, unpublishAt: null, sortWeight: 0,
        notification: { send: false, title: '', body: '', audience: 'all', when: 'publish' },
      } as ProductInput);
  const p = base;

  // ---- text fields ----
  if (r.title) p.title = r.title;
  if (r.subtitle) p.subtitle = r.subtitle;
  if (r.brand) p.brand = r.brand;
  if (r.description) p.description = r.description;
  if (r.highlights) p.highlights = splitList(r.highlights, /[|\n]/).slice(0, 8);
  if (r.fabricType) p.fabricType = r.fabricType;
  if (r.compositionCare) p.compositionCare = r.compositionCare;
  if (r.fabricStory) p.fabricStory = r.fabricStory;
  if (r.careRituals) p.careRituals = r.careRituals;
  if (r.badge) p.badgeText = r.badge.toUpperCase().slice(0, 40);
  if (r.searchTags) p.searchTags = splitList(r.searchTags).map((t) => t.slice(0, 40));

  // ---- taxonomy ----
  if (r.department) {
    const d = findBy(ctx.departments, r.department);
    if (!d) errors.push(`Department “${r.department}” not found (use ${ctx.departments.map((x) => x.label).join(' / ')})`);
    else p.departmentId = d.id;
  }
  let categoryChanged = false;
  if (r.category) {
    const inDept = ctx.categories.filter((c) => !p.departmentId || c.departmentId === p.departmentId);
    const c = findBy(inDept, r.category) ?? findBy(ctx.categories, r.category);
    if (!c) errors.push(`Category “${r.category}” not found`);
    else {
      if (p.departmentId && c.departmentId !== p.departmentId) errors.push(`Category “${c.label}” is not in that department`);
      categoryChanged = c.id !== p.categoryId;
      p.categoryId = c.id;
    }
  }
  const category = ctx.categories.find((c) => c.id === p.categoryId);
  if (r.garmentType) {
    const g = findBy(ctx.garmentTypes.filter((x) => x.categoryId === p.categoryId), r.garmentType);
    if (!g) errors.push(`Garment Type “${r.garmentType}” is not in ${category?.label ?? 'that category'} (options: ${ctx.garmentTypes.filter((x) => x.categoryId === p.categoryId).map((x) => x.label).join(', ')})`);
    else p.garmentTypeId = g.id;
  } else if (categoryChanged) p.garmentTypeId = null;

  // ---- style code / slug ----
  if (isNew && category) {
    p.styleCode = code || nextStyleCode(category.stylePrefix, [...ctx.takenStyleCodes]);
    if (ctx.takenStyleCodes.has(p.styleCode)) errors.push(`Style Code ${p.styleCode} is used twice in this file`);
    let slug = slugify(p.title) || slugify(p.styleCode);
    for (let i = 2; ctx.takenSlugs.has(slug); i++) slug = `${slugify(p.title).slice(0, 74)}-${i}`;
    p.slug = slug;
  }

  // ---- prices ----
  if (r.price) {
    const n = money(r.price);
    if (!Number.isFinite(n) || n < 1) errors.push(`Selling Price “${r.price}” must be a whole number of rupees`);
    else p.price = n;
  }
  if (r.mrp) {
    const n = money(r.mrp);
    if (!Number.isFinite(n) || n < 1) errors.push(`MRP “${r.mrp}” must be a number`);
    else p.mrp = n;
  } else if (isNew || p.mrp < p.price) p.mrp = p.price;
  if (p.mrp < p.price) errors.push(`MRP (${p.mrp}) is lower than the selling price (${p.price})`);
  if (r.offer) p.isOffer = yes(r.offer);
  else if (isNew) p.isOffer = p.mrp > p.price;

  // ---- colours, sizes, stock ----
  const colorsBefore = p.colors.map((c) => c.name);
  if (r.colors) {
    const cols = parseColors(r.colors, errors);
    if (cols.length) {
      const byName = new Map(p.colors.map((c) => [c.name.toLowerCase(), c]));
      p.colors = cols.map((c, i) => ({ ...(byName.get(c.name.toLowerCase()) ?? {}), name: c.name, hex: c.hex, isDefault: i === 0 }));
      const dup = cols.map((c) => c.name.toLowerCase()).filter((n, i, a) => a.indexOf(n) !== i);
      if (dup.length) errors.push(`Colour listed twice: ${dup.join(', ')}`);
      for (const c of cols) if (!HEX_RE.test(c.hex)) errors.push(`Colour ${c.name}: bad hex ${c.hex}`);
      // photos of removed colours go
      const keep = new Set(p.colors.map((c) => c.name));
      const removed = colorsBefore.filter((n) => !keep.has(n));
      if (removed.length) p.media = p.media.filter((m) => !m.colorName || keep.has(m.colorName));
    }
  }
  if (r.sizes) {
    const list = splitList(r.sizes).map((s) => s.toUpperCase());
    const allowed = category?.sizes ?? [];
    const allowedUpper = new Map(allowed.map((s) => [s.toUpperCase(), s]));
    const sizes: string[] = [];
    const custom: string[] = [];
    for (const s of list) {
      const known = allowedUpper.get(s);
      if (known) sizes.push(known);
      else {
        sizes.push(s);
        custom.push(s);
      }
    }
    if (custom.length) warnings.push(`Sizes not in the ${category?.label ?? ''} size list were added as custom sizes: ${custom.join(', ')}`);
    p.sizes = [...new Set(sizes)];
    p.customSizes = [...new Set([...p.customSizes.filter((s) => p.sizes.includes(s)), ...custom])];
  }
  if (r.popularSize) {
    const s = p.sizes.find((x) => x.toUpperCase() === r.popularSize.toUpperCase());
    if (!s) warnings.push(`Popular Size ${r.popularSize} is not one of the sizes; ignored`);
    else p.popularSize = s;
  } else if (p.popularSize && !p.sizes.includes(p.popularSize)) p.popularSize = null;

  // rebuild variants: keep SKUs/stock of combinations that still exist
  const prevVariants = new Map(p.variants.map((v) => [`${v.colorName}|${v.size}`, v]));
  const prefix = category?.stylePrefix ?? 'GEN';
  const fresh: ProductInput['variants'] = [];
  for (const c of p.colors) for (const s of p.sizes) {
    const old = prevVariants.get(`${c.name}|${s}`);
    fresh.push(old ? { ...old } : { colorName: c.name, size: s, sku: generateSku(prefix, p.title || 'Product', c.name, s), stockQty: 0, lowStockThreshold: 3, isActive: true });
  }
  const newOnes = fresh.filter((v) => !prevVariants.has(`${v.colorName}|${v.size}`));
  const ownSkus = new Set(fresh.filter((v) => prevVariants.has(`${v.colorName}|${v.size}`)).map((v) => v.sku));
  const taken = new Set([...ctx.takenSkus].filter((s) => !ownSkus.has(s)));
  for (const s of ownSkus) taken.add(s);
  const unique = dedupeSkus(newOnes.map((v) => v.sku), taken);
  newOnes.forEach((v, i) => (v.sku = unique[i]));
  p.variants = fresh;

  if (r.stock) {
    const single = /^\d+$/.test(r.stock.replace(/\s|pcs/gi, ''));
    if (single) {
      const n = Number(r.stock.replace(/\D/g, ''));
      p.variants.forEach((v) => (v.stockQty = n));
    } else {
      if (isNew) p.variants.forEach((v) => (v.stockQty = 0));
      for (const part of splitList(r.stock, /[|\n;]/)) {
        const m = /^(.+?)\s+(\S+)\s*[:=]\s*(\d+)\s*(pcs)?$/i.exec(part);
        const v = m && p.variants.find((x) => x.colorName.toLowerCase() === m[1].trim().toLowerCase() && x.size.toUpperCase() === m[2].toUpperCase());
        if (!m) errors.push(`Stock “${part}”: write it as Colour Size: qty, e.g. Champagne 34C: 8`);
        else if (!v) errors.push(`Stock “${part}”: no such colour/size on this product`);
        else v.stockQty = Number(m[3]);
      }
    }
  } else if (isNew) warnings.push('No stock given: every size starts at 0 (sold out)');

  // ---- fit specs (category attributes) ----
  const defs = ctx.attributes.filter((a) => a.categoryId === p.categoryId);
  if (categoryChanged) p.attributes = {};
  if (r.fitSpecs) {
    for (const part of splitList(r.fitSpecs, /[|\n;]/)) {
      const i = part.indexOf(':');
      if (i < 0) {
        errors.push(`Fit Specs “${part}”: write it as Name: value`);
        continue;
      }
      const name = part.slice(0, i).trim();
      const value = part.slice(i + 1).trim();
      const def = findBy(defs, name);
      if (!def) {
        warnings.push(`Fit Specs “${name}” is not an attribute of ${category?.label ?? 'this category'}; ignored`);
        continue;
      }
      if (def.inputType === 'number') {
        const n = Number(value);
        if (!Number.isFinite(n)) errors.push(`${def.label}: “${value}” is not a number`);
        else p.attributes[def.id] = n;
      } else if (def.inputType === 'select' || def.inputType === 'multiselect') {
        const vals = def.inputType === 'multiselect' ? splitList(value) : [value];
        const matched = vals.map((v) => def.options.find((o) => norm(o) === norm(v)));
        if (matched.some((x) => !x)) errors.push(`${def.label}: “${value}” is not one of ${def.options.join(' / ')}`);
        else p.attributes[def.id] = def.inputType === 'multiselect' ? (matched as string[]) : matched[0]!;
      } else p.attributes[def.id] = value;
    }
  }
  const missingAttrs = defs.filter((d) => d.required && (p.attributes[d.id] === undefined || p.attributes[d.id] === ''));
  if (missingAttrs.length && yes(r.publish)) warnings.push(`Fit Specs missing (needed to publish): ${missingAttrs.map((d) => d.label).join(', ')}`);

  // ---- return rule ----
  if (r.returnRule) {
    const v = norm(r.returnRule);
    const rule =
      ctx.returnRules.find((x) => norm(x.label) === v) ??
      (/^7|7day/.test(v) ? ctx.returnRules.find((x) => x.windowDays === 7) : undefined) ??
      (/^14|14day/.test(v) ? ctx.returnRules.find((x) => x.windowDays === 14) : undefined) ??
      (/seal|hygiene/.test(v) ? ctx.returnRules.find((x) => x.type === 'sealed_only') : undefined) ??
      (/non|noreturn/.test(v) ? ctx.returnRules.find((x) => x.type === 'non_returnable') : undefined);
    if (!rule) errors.push(`Return Rule “${r.returnRule}” not recognised (use ${ctx.returnRules.map((x) => x.label).join(' / ')})`);
    else p.returnRuleId = rule.id;
  } else if (!p.returnRuleId && category?.defaultReturnRuleId) p.returnRuleId = category.defaultReturnRuleId;

  // ---- flags ----
  if (r.active) p.isActive = !no(r.active);
  if (r.isNew) p.isNew = yes(r.isNew);
  if (r.featured) p.isFeatured = yes(r.featured);
  if (r.bestseller) p.isBestseller = yes(r.bestseller);

  // ---- photos (downloaded into our storage on import) ----
  if (r.mainPhoto) photos.main = urlList(r.mainPhoto, 'Main Photo URL', errors)[0] ?? null;
  if (r.colorPhotos) {
    for (const part of splitList(r.colorPhotos, /[|\n;]/)) {
      const i = part.search(/:\s*https?:/i);
      if (i < 0) {
        errors.push(`Colour Photo URLs “${part.slice(0, 40)}…”: write it as Colour: url, url`);
        continue;
      }
      const name = part.slice(0, i).trim();
      const color = p.colors.find((c) => c.name.toLowerCase() === name.toLowerCase());
      if (!color) {
        errors.push(`Colour Photo URLs: “${name}” is not one of this product's colours`);
        continue;
      }
      const urls = urlList(part.slice(i + 1), `Photos for ${name}`, errors);
      if (urls.length > MAX_IMAGES_PER_GROUP) errors.push(`Photos for ${name}: at most ${MAX_IMAGES_PER_GROUP} (got ${urls.length})`);
      photos.byColor[color.name] = urls.slice(0, MAX_IMAGES_PER_GROUP);
    }
  }
  if (r.detailPhotos) {
    const urls = urlList(r.detailPhotos, 'Detail Photo URLs', errors);
    if (urls.length > MAX_IMAGES_PER_GROUP) errors.push(`Detail photos: at most ${MAX_IMAGES_PER_GROUP} (got ${urls.length})`);
    photos.detail = urls.slice(0, MAX_IMAGES_PER_GROUP);
  }
  const hasMain = !!photos.main || p.media.some((m) => m.kind === 'image' && m.role === 'main');
  if (!hasMain && isNew) warnings.push('No main photo: the product stays a draft until you add one');

  if (errors.length) return result(null);
  const parsed = productInputSchema.safeParse(p);
  if (!parsed.success) {
    for (const i of parsed.error.issues) errors.push(`${i.path.join('.') || 'row'}: ${i.message}`);
    return result(null);
  }
  // reserve identifiers so later rows in the same file don't collide
  ctx.takenStyleCodes.add(parsed.data.styleCode);
  ctx.takenSlugs.add(parsed.data.slug);
  for (const v of parsed.data.variants) ctx.takenSkus.add(v.sku);
  return result(parsed.data);
}

// ---------------- CSV ----------------

/** RFC 4180 CSV parser (quotes, escaped quotes, CRLF, newlines inside quotes, BOM; auto-detects ; or tab separators). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const sep = count('\t') > count(',') && count('\t') >= count(';') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Finds the header row (first row with a Product Name or Style Code column) and maps the rest to ImportRow objects. */
export function rowsFromTable(table: string[][]): { rows: { rowNumber: number; data: Partial<ImportRow> }[]; unknownHeaders: string[]; error?: string } {
  const headerIdx = table.findIndex((r) => r.some((c) => headerKey(c) === 'title') || r.some((c) => headerKey(c) === 'styleCode'));
  if (headerIdx < 0) return { rows: [], unknownHeaders: [], error: 'Could not find the header row. Use the template: the first row must have “Product Name”, “Style Code”, …' };
  const header = table[headerIdx];
  const keys = header.map((h) => headerKey(h));
  const unknownHeaders = header.filter((h, i) => h.trim() && !keys[i]);
  const rows: { rowNumber: number; data: Partial<ImportRow> }[] = [];
  for (let i = headerIdx + 1; i < table.length; i++) {
    const data: Partial<ImportRow> = {};
    table[i].forEach((v, j) => {
      const k = keys[j];
      if (k && String(v ?? '').trim()) data[k] = String(v).trim();
    });
    if (Object.keys(data).length === 0) continue;
    // the template's grey "help" row is skipped
    if (data.title && /^3[–-]80 characters$/.test(data.title)) continue;
    rows.push({ rowNumber: i + 1, data });
  }
  return { rows, unknownHeaders };
}
