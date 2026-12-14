import { describe, expect, it } from 'vitest';
import { productInputSchema, publishBlockers, publishChecklist, type ProductInput } from '@/shared/schemas';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const base: ProductInput = productInputSchema.parse({
  styleCode: 'SR-BRA-001', slug: 'chantilly-silk-balconette', brand: 'Saint Roman Atelier', title: 'Chantilly Silk Balconette',
  subtitle: 'French Lace • Silk-Wrapped Wire', departmentId: U(1), categoryId: U(2), garmentTypeId: U(3),
  description: 'A balconette in French Chantilly lace with a silk-wrapped underwire.', fabricType: 'Mulberry Silk & French Lace',
  compositionCare: '78% Mulberry Silk, 22% French Lace. Cold hand wash.', highlights: ['French Lace', 'Silk Wire', 'Silk Lining'],
  price: 4280, mrp: 4950, colors: [{ name: 'Champagne', hex: '#EDDDC9', isDefault: true }, { name: 'Noir', hex: '#1A1C1A' }],
  sizes: ['32B', '34C'], variants: [{ colorName: 'Champagne', size: '34C', sku: 'SR-BRA-CSB-CHP-34C', stockQty: 8 }],
  media: [
    { mediaId: U(10), colorName: 'Champagne', kind: 'image', role: 'main' },
    { mediaId: U(11), colorName: 'Noir', kind: 'image', role: 'front' },
  ],
  attributes: { [U(20)]: 'Silk-Wrapped' }, returnRuleId: U(30),
});
const ctx = { categorySizes: ['32B', '34C', '36C'], requiredAttributes: [{ id: U(20), label: 'Wire Type' }] };

describe('product schema', () => {
  it('requires MRP and MRP ≥ price', () => {
    expect(productInputSchema.safeParse({ ...base, mrp: undefined }).success).toBe(false);
    const r = productInputSchema.safeParse({ ...base, mrp: 4000 });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain('MRP');
    expect(productInputSchema.safeParse({ ...base, mrp: 4280 }).success).toBe(true); // no discount is fine
  });
  it('validates hex, unique colour names, unique SKUs, highlights up to 8', () => {
    expect(productInputSchema.safeParse({ ...base, colors: [{ name: 'A', hex: 'EDDDC9' }] }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...base, colors: [{ name: 'Noir', hex: '#000000' }, { name: 'noir', hex: '#111111' }] }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...base, variants: [base.variants[0], { ...base.variants[0], size: '32B' }] }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...base, highlights: ['one', 'two'] }).success).toBe(true);
    expect(productInputSchema.safeParse({ ...base, highlights: Array.from({ length: 9 }, (_, i) => `point ${i}`) }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...base, extraSections: [{ title: '', body: 'x' }] }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...base, highlights: [] }).success).toBe(true);
  });
  it('style code format', () => {
    expect(productInputSchema.safeParse({ ...base, styleCode: 'BRA-1' }).success).toBe(false);
  });
});

describe('publish checklist', () => {
  it('passes a complete product; missing video is only a warning', () => {
    const items = publishChecklist(base, ctx);
    expect(publishBlockers(items)).toEqual([]);
    expect(items.find((i) => i.key === 'video')).toMatchObject({ ok: false, level: 'warning' });
  });
  it('blocks publishing with no images', () => {
    const b = publishBlockers(publishChecklist({ ...base, media: [] }, ctx)).map((x) => x.key);
    expect(b).toContain('mainImage');
    expect(b).toContain('colorImages');
  });
  it('blocks when a colour has no front photo', () => {
    const b = publishBlockers(publishChecklist({ ...base, media: [base.media[0]] }, ctx));
    expect(b.find((x) => x.key === 'colorImages')?.label).toContain('Noir');
  });
  it('blocks without MRP, attributes, return rule, care', () => {
    const b = publishBlockers(publishChecklist({ ...base, mrp: 0, attributes: {}, returnRuleId: null, compositionCare: '' }, ctx)).map((x) => x.key);
    expect(b).toEqual(expect.arrayContaining(['mrp', 'attributes', 'returnRule', 'care']));
  });
  it('sizes must belong to the size system unless added as custom', () => {
    expect(publishBlockers(publishChecklist({ ...base, sizes: ['XS'] }, ctx)).map((x) => x.key)).toContain('sizes');
    expect(publishBlockers(publishChecklist({ ...base, sizes: ['XS'], customSizes: ['XS'] }, ctx)).map((x) => x.key)).not.toContain('sizes');
  });
});
