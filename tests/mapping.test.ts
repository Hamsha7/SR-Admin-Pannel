import { describe, expect, it } from 'vitest';
import { computeStockLeft, toAppProduct, type ProductBundle } from '@/shared/mapping';

const urlFor = (b: string, p: string, size = 'original') => `https://cdn.test/${b}/${p}#${size}`;
const bundle: ProductBundle = {
  id: 'p1', slug: 'savannah-plunge-bra', styleCode: 'SR-BRA-001', brand: 'Saint Roman Atelier', title: 'Savannah', subtitle: null,
  departmentKey: 'women', appCategoryKey: 'bras', appSubcategory: 'Balconette', description: 'd', fabricType: 'Silk', compositionCare: 'c',
  highlights: ['a', 'b', 'c'], price: 2199, mrp: 3499, discountPercent: 37, badgeText: 'NEW', badgeTone: 'dark', ratingAvg: '4.90', reviewCount: 184,
  recommendPercent: 96, sizes: ['32B', '34B'], popularSize: '34B', searchTags: [], isNew: true, isOffer: false, isBestseller: true, isFeatured: false,
  updatedAt: '2026-12-14T00:00:00Z', returnRule: { type: 'returnable', windowDays: 7, customerText: '7 days', exchangeAllowed: true },
  colors: [{ id: 'c1', name: 'Champagne', hex: '#EDDDC9', sortOrder: 0, isDefault: true }, { id: 'c2', name: 'Noir', hex: '#141414', sortOrder: 1, isDefault: false }],
  variants: [
    { sku: 'A', colorId: 'c1', size: '32B', stockQty: 10, lowStockThreshold: 3, isActive: true },
    { sku: 'B', colorId: 'c1', size: '34B', stockQty: 2, lowStockThreshold: 3, isActive: true },
    { sku: 'C', colorId: 'c2', size: '32B', stockQty: 0, lowStockThreshold: 3, isActive: true },
    { sku: 'D', colorId: 'c2', size: '34B', stockQty: 1, lowStockThreshold: 3, isActive: false },
  ],
  media: [
    { bucket: 'product-images', path: 'p/front-noir.webp', kind: 'image', role: 'front', colorId: 'c2', sortOrder: 2, durationSec: null, aspectRatio: null, posterBucket: null, posterPath: null, autoplayMuted: true, loop: true, altText: null },
    { bucket: 'product-images', path: 'p/main.webp', kind: 'image', role: 'main', colorId: 'c1', sortOrder: 0, durationSec: null, aspectRatio: null, posterBucket: null, posterPath: null, autoplayMuted: true, loop: true, altText: null },
    { bucket: 'product-images', path: 'p/detail.webp', kind: 'image', role: 'detail', colorId: null, sortOrder: 1, durationSec: null, aspectRatio: null, posterBucket: null, posterPath: null, autoplayMuted: true, loop: true, altText: null },
    { bucket: 'product-videos', path: 'p/reel.mp4', kind: 'video', role: 'showcase', colorId: null, sortOrder: 3, durationSec: 12, aspectRatio: '9:16', posterBucket: 'product-videos', posterPath: 'p/poster.webp', autoplayMuted: true, loop: true, altText: null },
  ],
  attributes: [{ label: 'Wire Type', value: 'Silk-Wrapped' }, { label: 'Pack', value: ['1', '2'] }],
  relatedSlugs: ['matching-thong'],
};

describe('toAppProduct (app Product shape)', () => {
  const p = toAppProduct(bundle, urlFor);
  it('keeps the existing app fields', () => {
    expect(p).toMatchObject({
      id: 'savannah-plunge-bra', category: 'bras', department: 'women', subcategory: 'Balconette', price: 2199, originalPrice: 3499,
      discountPercent: 37, badge: 'NEW', badgeTone: 'dark', rating: 4.9, reviewCount: 184, sizes: ['32B', '34B'], popularSize: '34B',
      fabric: 'Silk', isNew: true, isBestseller: true, colors: [{ name: 'Champagne', hex: '#EDDDC9' }, { name: 'Noir', hex: '#141414' }],
    });
    expect(p.isOffer).toBeUndefined();
  });
  it('uses { uri } images: main → card size; gallery = default colour + shared shots', () => {
    expect(p.image).toEqual({ uri: 'https://cdn.test/product-images/p/main.webp#card' });
    expect(p.gallery?.map((g) => g.uri)).toEqual(['https://cdn.test/product-images/p/main.webp#full', 'https://cdn.test/product-images/p/detail.webp#full']);
    expect(Object.keys(p.mediaByColor)).toEqual(['Champagne', 'Noir']);
  });
  it('maps videos, attributes, return rule, variants and sold-out', () => {
    expect(p.videos[0]).toMatchObject({ durationSec: 12, aspectRatio: '9:16', autoplayMuted: true, posterUri: 'https://cdn.test/product-videos/p/poster.webp#card' });
    expect(p.attributes).toEqual({ 'Wire Type': 'Silk-Wrapped', Pack: '1, 2' });
    expect(p.returnRule).toMatchObject({ type: 'returnable', windowDays: 7 });
    expect(p.variants.map((v) => v.sku)).toEqual(['A', 'B', 'C']); // inactive D hidden
    expect(p.soldOut).toEqual([{ color: 'Noir', size: '32B' }]);
    expect(p.relatedIds).toEqual(['matching-thong']);
  });
  it('gives every colour its own photo set for the colour switcher', () => {
    expect(p.colors.map((c) => [c.name, c.images.map((i) => i.uri)])).toEqual([
      ['Champagne', ['https://cdn.test/product-images/p/main.webp#full']],
      ['Noir', ['https://cdn.test/product-images/p/front-noir.webp#full']],
    ]);
  });
  it('builds the Atelier Specifications sections, skipping empty ones and using store defaults', () => {
    const q = toAppProduct({
      ...bundle, fabricStory: 'Woven in Lyon', careRituals: '', deliveryNote: '', fitNote: '', extraSections: [{ title: 'Gift', body: 'Boxed' }],
      pdp: { titleDescription: 'Design', titleFabric: 'Fabric', titleCare: 'Care', titleDelivery: 'Delivery', defaultDeliveryNote: 'Free delivery', defaultFitNote: 'Fits {size}' },
    }, urlFor);
    expect(q.specifications.map((s) => [s.key, s.title, s.body, s.bullets.length])).toEqual([
      ['desc', 'Design', 'd', 3], ['fabric', 'Fabric', 'Woven in Lyon\nc', 0], ['delivery', 'Delivery', 'Free delivery', 0], ['extra-1', 'Gift', 'Boxed', 0],
    ]);
    expect(q.fitNote).toBe('Fits {size}');
  });
  it('no strike-through when MRP equals price', () => {
    const q = toAppProduct({ ...bundle, mrp: 2199, discountPercent: 0 }, urlFor);
    expect(q.originalPrice).toBeUndefined();
    expect(q.discountPercent).toBeUndefined();
  });
});

describe('stockLeft', () => {
  it('is the lowest in-stock quantity at or under the threshold', () => {
    expect(computeStockLeft(bundle.variants)).toBe(2);
    expect(computeStockLeft([{ ...bundle.variants[0] }])).toBeUndefined();
    expect(computeStockLeft([{ ...bundle.variants[2] }])).toBeUndefined(); // only sold-out
  });
});
