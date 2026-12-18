import { describe, expect, it } from 'vitest';
import { parseCsv, parseImportRow, rowsFromTable, headerKey, type ImportCtx } from '../src/shared/product-import';
import { toAppProduct, type ProductBundle } from '../src/shared/mapping';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function ctx(): ImportCtx {
  return {
    departments: [{ id: U(1), key: 'women', label: 'Women' }, { id: U(2), key: 'men', label: 'Men' }],
    categories: [{ id: U(10), key: 'bras', label: 'Bras & Bralettes', departmentId: U(1), stylePrefix: 'BRA', defaultReturnRuleId: U(30), sizes: ['32B', '34B', '34C', '36C'] }],
    garmentTypes: [{ id: U(20), categoryId: U(10), label: 'Balconette Bra', appSubcategory: 'Balconette' }],
    attributes: [{ id: U(40), categoryId: U(10), key: 'wire_type', label: 'Wire Type', inputType: 'select', options: ['Wired', 'Silk-Wrapped', 'Non-Wired'], required: true }],
    returnRules: [{ id: U(30), label: '7-day return & exchange', type: 'returnable', windowDays: 7 }, { id: U(31), label: 'Sealed-only', type: 'sealed_only', windowDays: null }],
    defaultBrand: 'Saint Roman Atelier',
    existing: new Map(),
    takenStyleCodes: new Set(['SR-BRA-001']),
    takenSlugs: new Set(),
    takenSkus: new Set(),
  };
}

const row = {
  title: 'Chantilly Silk Balconette', department: 'Women', category: 'bras', garmentType: 'Balconette Bra',
  description: 'Handcrafted in limited numbered runs with delicate French Chantilly scallops.', fabricType: 'Silk', compositionCare: '100% silk. Hand wash.',
  price: 'INR 4,280', mrp: '4950', colors: 'Champagne (#EDDDC9), Noir #1A1C1A', sizes: '34b, 34C', stock: 'Champagne 34C: 8 | Noir 34B: 2',
  fitSpecs: 'Wire Type: silk-wrapped', returnRule: '7-day', publish: 'yes', colorPhotos: 'Champagne: https://x.test/a.jpg, https://x.test/b.jpg | Noir: https://x.test/c.jpg',
};

describe('product import', () => {
  it('parses a full new product row', () => {
    const r = parseImportRow(row, 3, ctx());
    expect(r.errors).toEqual([]);
    expect(r.action).toBe('create');
    const p = r.input!;
    expect(p.styleCode).toBe('SR-BRA-002');
    expect(p.slug).toBe('chantilly-silk-balconette');
    expect(p.price).toBe(4280);
    expect(p.mrp).toBe(4950);
    expect(p.isOffer).toBe(true);
    expect(p.colors.map((c) => [c.name, c.hex, c.isDefault])).toEqual([['Champagne', '#EDDDC9', true], ['Noir', '#1A1C1A', false]]);
    expect(p.sizes).toEqual(['34B', '34C']);
    expect(p.variants).toHaveLength(4);
    expect(p.variants.find((v) => v.colorName === 'Champagne' && v.size === '34C')?.stockQty).toBe(8);
    expect(p.variants.find((v) => v.colorName === 'Champagne' && v.size === '34B')?.stockQty).toBe(0);
    expect(p.attributes[U(40)]).toBe('Silk-Wrapped');
    expect(p.returnRuleId).toBe(U(30));
    expect(r.photos.byColor).toEqual({ Champagne: ['https://x.test/a.jpg', 'https://x.test/b.jpg'], Noir: ['https://x.test/c.jpg'] });
    expect(r.publish).toBe(true);
  });

  it('reports clear errors and skips the row', () => {
    const r = parseImportRow({ ...row, colors: 'Champagne', price: 'abc', garmentType: 'Kimono', fitSpecs: 'Wire Type: Steel' }, 4, ctx());
    expect(r.input).toBeNull();
    expect(r.errors.join(' ')).toMatch(/Garment Type/);
    expect(r.errors.join(' ')).toMatch(/Selling Price/);
  });

  it('requires the key fields for a new product', () => {
    const r = parseImportRow({ title: 'Only a name' }, 5, ctx());
    expect(r.input).toBeNull();
    expect(r.errors.some((e) => e.startsWith('Department'))).toBe(true);
  });

  it('gives consecutive style codes and unique slugs within one file', () => {
    const c = ctx();
    const a = parseImportRow(row, 2, c).input!;
    const b = parseImportRow(row, 3, c).input!;
    expect([a.styleCode, b.styleCode]).toEqual(['SR-BRA-002', 'SR-BRA-003']);
    expect(b.slug).toBe('chantilly-silk-balconette-2');
    expect(new Set([...a.variants, ...b.variants].map((v) => v.sku)).size).toBe(8);
  });

  it('updates an existing product, keeping blank cells', () => {
    const c = ctx();
    const first = parseImportRow(row, 2, c).input!;
    c.existing.set(first.styleCode, { ...first, id: U(99) });
    const r = parseImportRow({ styleCode: first.styleCode.toLowerCase(), price: '3999', stock: '5' }, 2, c);
    expect(r.errors).toEqual([]);
    expect(r.action).toBe('update');
    expect(r.input!.title).toBe(first.title);
    expect(r.input!.price).toBe(3999);
    expect(r.input!.variants.every((v) => v.stockQty === 5)).toBe(true);
    expect(r.input!.variants.map((v) => v.sku)).toEqual(first.variants.map((v) => v.sku));
  });

  it('reads CSV with quotes, commas and newlines, and maps sheet headers', () => {
    const t = parseCsv('﻿Product Name,Colours (Name + Hex Code),Selling Price (INR)\r\n"Robe, Silk","Noir #1A1C1A, Champagne #EDDDC9",5400\n"Two\nlines","",1\n');
    expect(t).toEqual([['Product Name', 'Colours (Name + Hex Code)', 'Selling Price (INR)'], ['Robe, Silk', 'Noir #1A1C1A, Champagne #EDDDC9', '5400'], ['Two\nlines', '', '1']]);
    const { rows } = rowsFromTable(t);
    expect(rows[0].data).toEqual({ title: 'Robe, Silk', colors: 'Noir #1A1C1A, Champagne #EDDDC9', price: '5400' });
    expect(headerKey('Product ID / Style Code')).toBe('styleCode');
    expect(headerKey('Category -> Cloth Type')).toBeNull();
  });
});

describe('photo order in the app', () => {
  it('keeps the admin drag order (main first), not role order', () => {
    const media = (path: string, role: string, sortOrder: number, colorId: string | null = 'c1') => ({
      bucket: 'product-images', path, kind: 'image' as const, role, colorId, sortOrder, durationSec: null, aspectRatio: null, posterBucket: null, posterPath: null, autoplayMuted: true, loop: true, altText: null,
    });
    const b = {
      id: 'p', slug: 'p', styleCode: 'SR-BRA-001', brand: 'b', title: 't', subtitle: null, departmentKey: 'women', appCategoryKey: 'bras', appSubcategory: null,
      description: '', fabricType: '', compositionCare: '', highlights: [], price: 1, mrp: 1, discountPercent: 0, badgeText: null, badgeTone: null, ratingAvg: 0, reviewCount: 0,
      recommendPercent: null, sizes: [], popularSize: null, searchTags: [], isNew: false, isOffer: false, isBestseller: false, isFeatured: false, updatedAt: new Date(), returnRule: null,
      colors: [{ id: 'c1', name: 'Noir', hex: '#000000', sortOrder: 0, isDefault: true }], variants: [], attributes: [], relatedSlugs: [],
      media: [media('detail.webp', 'detail', 1), media('back.webp', 'back', 2), media('front.webp', 'front', 3), media('main.webp', 'main', 9)],
    } as unknown as ProductBundle;
    const app = toAppProduct(b, (_b, p) => `https://cdn.test/${p}`);
    expect(app.colors[0].images.map((i) => i.uri.split('/').pop())).toEqual(['main.webp', 'detail.webp', 'back.webp', 'front.webp']);
  });
});
