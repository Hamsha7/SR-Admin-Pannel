/**
 * Reads the mobile app's src/data/catalog.ts (READ-ONLY, the app is never modified)
 * and writes its values as JSON so the seed can load them.
 *
 * Usage: npx tsx scripts/extract-catalog.ts "<path-to-app>/src/data/catalog.ts" [out.json]
 *
 * Image references like `Images.pdHeroModel` become the string "@image:pdHeroModel",
 * which the seed maps to the PNG file `pd_hero_model.png` in the app's src/assets/images.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const src = process.argv[2];
const out = process.argv[3] ?? 'db/seed/catalog-products.json';
if (!src) {
  console.error('Usage: tsx scripts/extract-catalog.ts <path/to/catalog.ts> [out.json]');
  process.exit(1);
}

const code = readFileSync(src, 'utf8');
const js = ts.transpileModule(code, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

const Images = new Proxy({}, { get: (_t, key) => `@image:${String(key)}` });
const module = { exports: {} as Record<string, unknown> };
const requireStub = (id: string) => {
  if (id.includes('assets')) return { Images };
  return {};
};
vm.runInNewContext(js, { module, exports: module.exports, require: requireStub, console });

const e = module.exports as Record<string, unknown>;
const data = {
  extractedAt: new Date().toISOString(),
  products: e.PRODUCTS,
  coupons: e.COUPONS,
  notifications: e.DEFAULT_NOTIFICATIONS,
  reviews: e.CLIENT_REVIEWS,
  orders: e.DEFAULT_ORDERS,
};
writeFileSync(out, JSON.stringify(data, null, 2));
console.log(`Wrote ${(e.PRODUCTS as unknown[]).length} products to ${out}`);
