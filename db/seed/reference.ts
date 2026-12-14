/** Reference data from the requirements Sheet (Section 2.2) plus the app's other categories. */
export const SIZE_SYSTEMS = [
  { name: 'band_cup', label: 'Band + Cup', sizes: ['30B', '30C', '32A', '32B', '32C', '32D', '34A', '34B', '34C', '34D', '36B', '36C', '36D', '38C', '38D'] },
  { name: 'alpha', label: 'Alpha (XS–XXL)', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { name: 'alpha_dual', label: 'Alpha or Dual (XS–XL, XS/S…L/XL)', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XS/S', 'S/M', 'M/L', 'L/XL'] },
  { name: 'waist', label: 'Waist (28–38)', sizes: ['28', '30', '32', '34', '36', '38'] },
  { name: 'men_tops', label: 'Men tops (Alpha + Collar)', sizes: ['S', 'M', 'L', 'XL', 'XXL', '38', '40', '42', '44'] },
  { name: 'age', label: 'Age (2-3Y … 10Y)', sizes: ['2-3Y', '4Y', '6Y', '8Y', '10Y'] },
];

export const RETURN_RULES = [
  { key: 'r7', label: '7-day return & exchange', type: 'returnable', windowDays: 7, exchangeAllowed: true, customerText: 'Return or size exchange within 7 days of delivery, with tags intact.' },
  { key: 'r14', label: '14-day return & exchange', type: 'returnable', windowDays: 14, exchangeAllowed: true, customerText: 'Return or size exchange within 14 days of delivery, with tags intact.' },
  { key: 'sealed', label: 'Sealed-only (non-returnable once opened)', type: 'sealed_only', windowDays: null, exchangeAllowed: false, customerText: 'For hygiene reasons this item can only be returned if the hygiene seal is unopened.' },
  { key: 'none', label: 'Non-returnable', type: 'non_returnable', windowDays: null, exchangeAllowed: false, customerText: 'This item cannot be returned or exchanged.' },
] as const;

type Attr = { key: string; label: string; inputType: 'select' | 'multiselect' | 'text' | 'number'; options?: string[]; required?: boolean };
const NIGHT_ATTRS: Attr[] = [
  { key: 'fit_type', label: 'Fit Type', inputType: 'select', options: ['Bias Cut', 'Relaxed Wrap', 'Tailored', 'Relaxed'], required: true },
  { key: 'length', label: 'Length', inputType: 'select', options: ['Mini', 'Midi', 'Full'], required: true },
  { key: 'sleeve_neck', label: 'Sleeve / Neck Style', inputType: 'select', options: ['Kimono', 'Sleeveless', 'Cami Strap', 'Long Sleeve', 'Short Sleeve', 'V-Neck', 'Cowl Neck', 'Notch Collar'], required: true },
  { key: 'material', label: 'Material', inputType: 'text', required: true },
];

export const CATEGORIES: {
  key: string; dept: 'women' | 'men' | 'kids'; label: string; app: string; prefix: string; sizeSystem: string; returnRule: string;
  garmentTypes: [string, string][]; attrs: Attr[];
}[] = [
  {
    key: 'bras', dept: 'women', label: 'Bras & Bralettes', app: 'bras', prefix: 'BRA', sizeSystem: 'band_cup', returnRule: 'r7',
    garmentTypes: [['Balconette Bra', 'Balconette'], ['T-Shirt Bra', 'T-Shirt'], ['Plunge Bra', 'Plunge'], ['Wireless & Soft Cup', 'Wireless & Soft Cup'],
      ['Bridal Couture', 'Bridal Couture'], ['Full Coverage Bra', 'Full Coverage'], ['Bralette', 'Bralette']],
    attrs: [
      { key: 'wire_type', label: 'Wire Type', inputType: 'select', options: ['Wired', 'Silk-Wrapped', 'Non-Wired'], required: true },
      { key: 'padding', label: 'Padding', inputType: 'select', options: ['Unlined', 'Padded', 'Push-Up'], required: true },
      { key: 'coverage', label: 'Coverage', inputType: 'select', options: ['Demi', 'Balconette', 'Moderate', 'Full'], required: true },
      { key: 'material', label: 'Material', inputType: 'text', required: true },
    ],
  },
  {
    key: 'panties', dept: 'women', label: 'Panties & Shapewear', app: 'panties', prefix: 'PNT', sizeSystem: 'alpha', returnRule: 'sealed',
    garmentTypes: [['Thong', 'Thongs'], ['Hipster', 'Hipsters'], ['Bikini Brief', 'Bikini'], ['Brief', 'Briefs'], ['Shapewear', 'Shapewear']],
    attrs: [
      { key: 'rise', label: 'Rise', inputType: 'select', options: ['Low', 'Mid', 'High'], required: true },
      { key: 'back_coverage', label: 'Back Coverage', inputType: 'select', options: ['Minimal', 'Moderate', 'Full'], required: true },
      { key: 'material', label: 'Material', inputType: 'text', required: true },
      { key: 'pack_qty', label: 'Pack Qty', inputType: 'select', options: ['1', '2', '3'], required: true },
    ],
  },
  {
    key: 'silk-slips', dept: 'women', label: 'Silk Slips', app: 'silk-slips', prefix: 'SLP', sizeSystem: 'alpha_dual', returnRule: 'r7',
    garmentTypes: [['Silk Slip Dress', 'Silk Slip Dresses']], attrs: NIGHT_ATTRS,
  },
  {
    key: 'nightwear', dept: 'women', label: 'Nightwear, Robes & Silk Slips', app: 'nightwear', prefix: 'NGT', sizeSystem: 'alpha_dual', returnRule: 'r7',
    garmentTypes: [['Kimono Robe', 'Kimono & Robes'], ['Pajama Set', 'Nightwear'], ['Nightdress', 'Nightwear']], attrs: NIGHT_ATTRS,
  },
  {
    key: 'loungewear', dept: 'women', label: 'Loungewear', app: 'loungewear', prefix: 'LNG', sizeSystem: 'alpha_dual', returnRule: 'r7',
    garmentTypes: [['Kimono & Robe', 'Kimono & Robes'], ['Lounge Set', 'Loungewear']], attrs: NIGHT_ATTRS,
  },
  {
    key: 'men-innerwear', dept: 'men', label: 'Men — Innerwear', app: 'men-innerwear', prefix: 'MIN', sizeSystem: 'alpha', returnRule: 'sealed',
    garmentTypes: [['Brief', 'Innerwear'], ['Boxer', 'Innerwear'], ['Trunk', 'Innerwear']],
    attrs: [
      { key: 'fit_type', label: 'Fit Type', inputType: 'select', options: ['Contoured', 'Relaxed'], required: true },
      { key: 'waistband', label: 'Waistband', inputType: 'select', options: ['Brushed Flatlock', 'Covered'], required: true },
      { key: 'material', label: 'Material', inputType: 'text', required: true },
      { key: 'pack_qty', label: 'Pack Qty', inputType: 'select', options: ['1', '2', '3'], required: true },
    ],
  },
  {
    key: 'men-shirts', dept: 'men', label: 'Men — Shirts, Tees & Lounge', app: 'men-shirts', prefix: 'MSH', sizeSystem: 'men_tops', returnRule: 'r7',
    garmentTypes: [['Shirt', 'Shirts'], ['T-Shirt', 'T-Shirts'], ['Lounge Set', 'Loungewear'], ['Nightwear', 'Nightwear'], ['Activewear', 'Activewear']],
    attrs: [
      { key: 'fit', label: 'Fit', inputType: 'select', options: ['Slim', 'Regular', 'Relaxed'], required: true },
      { key: 'material', label: 'Material', inputType: 'text', required: true },
    ],
  },
  {
    key: 'men-trousers', dept: 'men', label: 'Men — Trousers & Jeans', app: 'men-trousers', prefix: 'MTR', sizeSystem: 'waist', returnRule: 'r7',
    garmentTypes: [['Trousers', 'Trousers'], ['Jeans', 'Jeans']],
    attrs: [
      { key: 'fit', label: 'Fit', inputType: 'select', options: ['Slim', 'Regular', 'Relaxed'], required: true },
      { key: 'material', label: 'Material', inputType: 'text', required: true },
    ],
  },
  {
    key: 'kids', dept: 'kids', label: 'Kids Collection', app: 'kids', prefix: 'KID', sizeSystem: 'age', returnRule: 'r7',
    garmentTypes: [['Sleepwear Set', 'Sleepwear'], ['Cashmere Layer', 'Cashmere'], ['Essentials', 'Essentials'], ['Gift Set', 'Gifting']],
    attrs: [
      { key: 'age_height', label: 'Age / Height range (cm)', inputType: 'text', required: true },
      { key: 'hypoallergenic_fabric', label: 'Hypoallergenic Fabric', inputType: 'select', options: ['Organic Cotton', 'Cashmere'], required: true },
      { key: 'set_pieces', label: 'Set Pieces', inputType: 'number', required: false },
    ],
  },
];

/** Sheet section 2.3 sample products. Seeded as drafts: they have no photos yet, and photos are required to publish. */
export const SAMPLE_PRODUCTS = [
  {
    styleCode: 'SR-BRA-001', slug: 'chantilly-silk-balconette', title: 'Chantilly Silk Balconette', subtitle: 'French Lace • Silk-Wrapped Wire',
    category: 'bras', garmentType: 'Balconette Bra', price: 4280, mrp: 4950, colors: [['Champagne', '#EDDDC9'], ['Noir', '#1A1C1A']],
    sizes: ['32B', '32C', '34B', '34C', '36C'], popularSize: '34B', sampleSku: ['SR-BRA-CSB-CHP-34C', 8],
    attrs: { wire_type: 'Silk-Wrapped', padding: 'Unlined', coverage: 'Moderate', material: 'Mulberry Silk & French Lace' },
    fabric: 'Mulberry Silk & French Lace', care: '78% Mulberry Silk, 22% French Lace. Cold hand wash.', returnRule: 'r7',
    flags: { isActive: true, isNew: true, isFeatured: true },
    highlights: ['French Leavers Lace', 'Silk-Wrapped Wire', 'Mulberry Silk Lining'],
    description: 'A balconette in French Chantilly lace with a silk-wrapped underwire and pure mulberry silk lining, cut for a gentle lift and a clean line under fine knits.',
  },
  {
    styleCode: 'SR-PNT-005', slug: 'dentelle-silk-bikini-brief', title: 'Dentelle Silk Bikini Brief', subtitle: 'Invisible Edge • Cotton Gusset',
    category: 'panties', garmentType: 'Bikini Brief', price: 1650, mrp: 1950, colors: [['Champagne', '#EDDDC9'], ['Noir', '#1A1C1A']],
    sizes: ['XS', 'S', 'M', 'L', 'XL'], popularSize: 'M', sampleSku: ['SR-PNT-DSB-CHP-M', 14],
    attrs: { rise: 'Mid', back_coverage: 'Moderate', pack_qty: '1', material: 'Chantilly Lace & Modal' },
    fabric: 'Chantilly Lace & Modal', care: 'Chantilly lace with modal body and cotton gusset. Cold hand wash, dry flat.', returnRule: 'sealed',
    flags: { isActive: true, isBestseller: true },
    highlights: ['Invisible Edge', 'Cotton Gusset', 'Chantilly Lace'],
    description: 'A mid-rise bikini brief in Chantilly lace and soft modal with laser-cut invisible edges and a breathable cotton gusset for all-day comfort.',
  },
  {
    styleCode: 'SR-NGT-006', slug: 'savannah-mulberry-silk-robe', title: 'Savannah Mulberry Silk Robe', subtitle: 'Floor-Grazing • Silk Sash',
    category: 'nightwear', garmentType: 'Kimono Robe', price: 5400, mrp: 6800, colors: [['Noir', '#1A1C1A'], ['Champagne', '#EDDDC9']],
    sizes: ['XS/S', 'S/M', 'M/L'], popularSize: 'S/M', sampleSku: ['SR-NGT-SMR-NOI-SM', 8],
    attrs: { fit_type: 'Relaxed Wrap', sleeve_neck: 'Kimono', length: 'Full', material: '22-Momme Mulberry Silk Charmeuse' },
    fabric: '22-Momme Mulberry Silk Charmeuse', care: '100% Mulberry Silk. Dry clean or cold hand wash, dry in shade.', returnRule: 'r7',
    flags: { isActive: true, isNew: true },
    highlights: ['22-Momme Silk', 'Floor-Grazing', 'Silk Sash'],
    description: 'A floor-grazing kimono robe in 22-momme mulberry silk charmeuse with a relaxed wrap, deep kimono sleeves and a matching silk sash.',
  },
];
