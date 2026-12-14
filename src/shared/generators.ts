/** Discount % shown in the app: round((MRP - price) / MRP * 100). */
export function calcDiscountPercent(price: number, mrp: number): number {
  if (!mrp || mrp <= price) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

/** Next style code for a prefix: SR-BRA-001, given existing codes. */
export function nextStyleCode(prefix: string, existing: string[]): string {
  const re = new RegExp(`^SR-${prefix}-(\\d+)$`);
  const max = existing.reduce((m, c) => {
    const hit = re.exec(c);
    return hit ? Math.max(m, parseInt(hit[1], 10)) : m;
  }, 0);
  return `SR-${prefix}-${String(max + 1).padStart(3, '0')}`;
}

/** 'Chantilly Silk Balconette' -> 'CSB' (initials, 2-3 letters). */
export function styleInitials(title: string): string {
  const words = title.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  let s = words.map((w) => w[0]).join('').toUpperCase();
  if (s.length < 2) s = (words[0] ?? 'XX').slice(0, 3).toUpperCase();
  return s.slice(0, 3);
}

/** 'Champagne' -> 'CHP', 'Noir' -> 'NOI', 'Obsidian Noir' -> 'OBN'. */
export function colorCode(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z ]/g, '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'CLR';
  if (words.length === 1) {
    const w = words[0];
    const consonants = w[0] + w.slice(1).replace(/[AEIOU]/g, '');
    return (consonants.length >= 3 ? consonants : w).slice(0, 3).padEnd(3, 'X');
  }
  return (words[0].slice(0, 2) + words[1][0]).slice(0, 3);
}

/** 'XS/S' -> 'XSS', '34C' -> '34C', '2-3Y' -> '23Y'. */
export function sizeCode(size: string): string {
  return size.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** SR-{CAT}-{STYLE}-{COLOR3}-{SIZE}, e.g. SR-BRA-CSB-CHP-34C */
export function generateSku(catPrefix: string, title: string, color: string, size: string): string {
  return `SR-${catPrefix}-${styleInitials(title)}-${colorCode(color)}-${sizeCode(size)}`;
}

export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Make every SKU in a list unique by suffixing -2, -3 ... */
export function dedupeSkus(skus: string[], taken: Set<string> = new Set()): string[] {
  const seen = new Set(taken);
  return skus.map((s) => {
    let out = s;
    let i = 2;
    while (seen.has(out)) out = `${s}-${i++}`;
    seen.add(out);
    return out;
  });
}
