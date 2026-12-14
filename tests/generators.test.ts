import { describe, expect, it } from 'vitest';
import { calcDiscountPercent, colorCode, dedupeSkus, generateSku, nextStyleCode, sizeCode, slugify, styleInitials } from '@/shared/generators';

describe('generators', () => {
  it('discount % = round((MRP − price) / MRP × 100)', () => {
    expect(calcDiscountPercent(4280, 4950)).toBe(14);
    expect(calcDiscountPercent(2199, 3499)).toBe(37);
    expect(calcDiscountPercent(1000, 1000)).toBe(0);
    expect(calcDiscountPercent(1000, 0)).toBe(0);
  });
  it('style codes increment per category prefix', () => {
    expect(nextStyleCode('BRA', [])).toBe('SR-BRA-001');
    expect(nextStyleCode('BRA', ['SR-BRA-001', 'SR-BRA-009', 'SR-PNT-020'])).toBe('SR-BRA-010');
  });
  it('builds SKUs as SR-{CAT}-{STYLE}-{COLOR3}-{SIZE}', () => {
    expect(styleInitials('Chantilly Silk Balconette')).toBe('CSB');
    expect(colorCode('Noir')).toBe('NOI');
    expect(colorCode('Obsidian Noir')).toBe('OBN');
    expect(sizeCode('S/M')).toBe('SM');
    expect(generateSku('BRA', 'Chantilly Silk Balconette', 'Noir', '34C')).toBe('SR-BRA-CSB-NOI-34C');
  });
  it('dedupes SKUs', () => {
    expect(dedupeSkus(['A', 'A', 'B'], new Set(['B']))).toEqual(['A', 'A-2', 'B-2']);
  });
  it('slugifies', () => {
    expect(slugify('Atelier Privé — Bordeaux Demi!')).toBe('atelier-prive-bordeaux-demi');
  });
});
