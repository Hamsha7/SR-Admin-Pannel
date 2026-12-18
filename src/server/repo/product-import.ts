import ExcelJS from 'exceljs';
import { sql } from '../db';
import type { AdminSession } from '../auth';
import { editorContext, getProductForEdit, saveProduct, PublishBlockedError } from './products';
import { importImageFromUrl } from './media';
import { IMPORT_COLUMNS, parseCsv, parseImportRow, rowsFromTable, type ImportCtx, type ParsedRow } from '@/shared/product-import';
import { slugify } from '@/shared/generators';
import { MAX_IMAGES_PER_GROUP } from '@/shared/constants';
import type { ProductInput } from '@/shared/schemas';

export const MAX_IMPORT_ROWS = 500;

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('hyperlink' in v) return String((v as ExcelJS.CellHyperlinkValue).hyperlink ?? (v as ExcelJS.CellHyperlinkValue).text ?? '');
    if ('result' in v) return cellText((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ('text' in v) return String((v as { text: unknown }).text);
    if ('error' in v) return '';
  }
  return String(v);
}

/** Reads an uploaded .xlsx or .csv into a table of strings (first sheet, or the one named "Products"). */
export async function readTable(file: { name: string; bytes: ArrayBuffer }): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.tsv') || name.endsWith('.txt')) return parseCsv(new TextDecoder('utf-8').decode(file.bytes));
  if (!name.endsWith('.xlsx')) throw new Error('Upload an Excel .xlsx or a .csv file (old .xls: open it and “Save as” .xlsx).');
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(file.bytes as any);
  } catch {
    throw new Error('This file could not be read as Excel (.xlsx).');
  }
  const ws = wb.worksheets.find((w) => /^products?$/i.test(w.name.trim())) ?? wb.worksheets[0];
  if (!ws) throw new Error('The workbook has no sheets.');
  const table: string[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    const cells: string[] = [];
    const vals = row.values as ExcelJS.CellValue[];
    for (let i = 1; i < vals.length; i++) cells.push(cellText(vals[i]).trim());
    table[n - 1] = cells;
  });
  return Array.from(table, (r) => r ?? []);
}

async function buildCtx(styleCodes: string[]): Promise<ImportCtx> {
  const c = await editorContext();
  const [codes, slugs, skus] = await Promise.all([
    sql`select id, style_code from products`,
    sql`select slug from products`,
    sql`select sku from product_variants`,
  ]);
  const wanted = new Set(styleCodes.map((s) => s.toUpperCase()));
  const existing = new Map<string, ProductInput>();
  for (const r of codes) {
    if (!wanted.has(String(r.styleCode).toUpperCase())) continue;
    const p = await getProductForEdit(r.id as string);
    if (p) existing.set(String(r.styleCode).toUpperCase(), p.input);
  }
  return {
    departments: c.departments.map((d: any) => ({ id: d.id, key: d.key, label: d.label })),
    categories: c.categories.map((x: any) => ({
      id: x.id, key: x.key, label: x.label, departmentId: x.departmentId, stylePrefix: x.stylePrefix, defaultReturnRuleId: x.defaultReturnRuleId, sizes: x.sizeSystemSizes ?? [],
    })),
    garmentTypes: c.garmentTypes.map((g: any) => ({ id: g.id, categoryId: g.categoryId, label: g.label, appSubcategory: g.appSubcategory })),
    attributes: c.attributes.map((a: any) => ({ id: a.id, categoryId: a.categoryId, key: a.key, label: a.label, inputType: a.inputType, options: a.options ?? [], required: a.required })),
    returnRules: c.returnRules.map((r: any) => ({ id: r.id, label: r.label, type: r.type, windowDays: r.windowDays })),
    defaultBrand: c.brands[0] ?? 'Saint Roman Atelier',
    existing,
    takenStyleCodes: new Set(codes.map((r) => String(r.styleCode).toUpperCase())),
    takenSlugs: new Set(slugs.map((r) => r.slug as string)),
    takenSkus: new Set(skus.map((r) => r.sku as string)),
  };
}

export interface ImportPreview {
  rows: (Omit<ParsedRow, 'input'> & { valid: boolean; photoCount: number; variantCount: number; price: number | null })[];
  unknownHeaders: string[];
  error?: string;
}

export async function previewImport(table: string[][]): Promise<ImportPreview> {
  const { rows, unknownHeaders, error } = rowsFromTable(table);
  if (error) return { rows: [], unknownHeaders, error };
  if (rows.length === 0) return { rows: [], unknownHeaders, error: 'The file has a header row but no products under it.' };
  if (rows.length > MAX_IMPORT_ROWS) return { rows: [], unknownHeaders, error: `Up to ${MAX_IMPORT_ROWS} products per file (this one has ${rows.length}). Split it into smaller files.` };
  const ctx = await buildCtx(rows.map((r) => r.data.styleCode ?? '').filter(Boolean));
  return {
    unknownHeaders,
    rows: rows.map(({ rowNumber, data }) => {
      const r = parseImportRow(data, rowNumber, ctx);
      const { input, ...rest } = r;
      return {
        ...rest,
        valid: !!input,
        photoCount: (r.photos.main ? 1 : 0) + Object.values(r.photos.byColor).flat().length + r.photos.detail.length,
        variantCount: input?.variants.length ?? 0,
        price: input?.price ?? null,
      };
    }),
  };
}

export interface ImportOutcome {
  rowNumber: number;
  styleCode: string;
  title: string;
  status: 'created' | 'updated' | 'skipped' | 'failed';
  productId?: string;
  liveStatus?: string;
  messages: string[];
}

/** Re-parses the file (never trusts the preview), downloads photos, then saves each valid row. Rows are independent. */
export async function commitImport(table: string[][], actor: AdminSession): Promise<ImportOutcome[]> {
  const { rows, error } = rowsFromTable(table);
  if (error) throw new Error(error);
  if (rows.length > MAX_IMPORT_ROWS) throw new Error(`Up to ${MAX_IMPORT_ROWS} products per file.`);
  const ctx = await buildCtx(rows.map((r) => r.data.styleCode ?? '').filter(Boolean));
  const out: ImportOutcome[] = [];
  for (const { rowNumber, data } of rows) {
    const r = parseImportRow(data, rowNumber, ctx);
    if (!r.input) {
      out.push({ rowNumber, styleCode: r.styleCode, title: r.title, status: 'skipped', messages: r.errors });
      continue;
    }
    const input = r.input;
    const messages = [...r.warnings];
    try {
      // ---- photos ----
      const folder = `products/${slugify(input.slug) || 'import'}`;
      const fetchOne = async (url: string, sub: string) => {
        try {
          return await importImageFromUrl(url, { bucket: 'product-images', folder: `${folder}/${sub}`, altText: input.title }, actor);
        } catch (e) {
          messages.push(`Photo not imported (${url.slice(0, 60)}…): ${(e as Error).message}`);
          return null;
        }
      };
      if (r.photos.main) {
        const m = await fetchOne(r.photos.main, 'main');
        if (m) {
          input.media = input.media.filter((x) => !(x.kind === 'image' && x.role === 'main'));
          const def = input.colors.find((c) => c.isDefault) ?? input.colors[0];
          input.media.unshift({ mediaId: m.mediaId, colorName: def?.name ?? null, kind: 'image', role: 'main', autoplayMuted: true, loop: true, sortOrder: 0 });
        }
      }
      for (const [color, urls] of Object.entries(r.photos.byColor)) {
        const got = [];
        for (const u of urls) got.push(await fetchOne(u, slugify(color)));
        const ok = got.filter((x) => !!x);
        if (!ok.length) continue;
        // a colour's photo list in the sheet replaces that colour's photos, in the sheet's order
        input.media = input.media.filter((x) => !(x.kind === 'image' && x.colorName === color && x.role !== 'main'));
        ok.slice(0, MAX_IMAGES_PER_GROUP).forEach((m, i) =>
          input.media.push({ mediaId: m.mediaId, colorName: color, kind: 'image', role: i === 0 ? 'front' : 'angle', autoplayMuted: true, loop: true, sortOrder: 0 }),
        );
      }
      if (r.photos.detail.length) {
        const ok = [];
        for (const u of r.photos.detail) {
          const m = await fetchOne(u, 'detail');
          if (m) ok.push(m);
        }
        if (ok.length) {
          input.media = input.media.filter((x) => !(x.kind === 'image' && !x.colorName && x.role !== 'main'));
          ok.slice(0, MAX_IMAGES_PER_GROUP).forEach((m) => input.media.push({ mediaId: m.mediaId, colorName: null, kind: 'image', role: 'detail', autoplayMuted: true, loop: true, sortOrder: 0 }));
        }
      }
      // a colour with photos but no "main": use the default colour's first photo as main
      if (!input.media.some((x) => x.kind === 'image' && x.role === 'main')) {
        const def = input.colors.find((c) => c.isDefault) ?? input.colors[0];
        const first = input.media.find((x) => x.kind === 'image' && x.colorName === def?.name);
        if (first) input.media.unshift({ ...first, role: 'main' });
      }
      input.media = input.media.map((m, i) => ({ ...m, sortOrder: i }));

      // ---- save ----
      let saved: { id: string; status: string };
      if (r.publish) {
        try {
          saved = await saveProduct(input, actor, 'publish');
        } catch (e) {
          if (!(e instanceof PublishBlockedError)) throw e;
          messages.push(`Saved as draft, not published. Missing: ${e.blockers.join('; ')}`);
          saved = await saveProduct({ ...input, status: input.id ? input.status === 'published' ? 'draft' : input.status : 'draft' }, actor, 'draft');
        }
      } else {
        saved = await saveProduct(input, actor, 'draft').catch(async (e) => {
          // an already-live product that the sheet left incomplete: keep the change but take it offline
          if (e instanceof PublishBlockedError) {
            messages.push(`Moved to draft because it is now incomplete: ${e.blockers.join('; ')}`);
            return saveProduct({ ...input, status: 'draft' }, actor, 'draft');
          }
          throw e;
        });
      }
      out.push({ rowNumber, styleCode: input.styleCode, title: input.title, status: r.action === 'update' ? 'updated' : 'created', productId: saved.id, liveStatus: saved.status, messages });
    } catch (e) {
      out.push({ rowNumber, styleCode: input.styleCode, title: input.title, status: 'failed', messages: [...messages, (e as Error).message] });
    }
  }
  return out;
}

/** The downloadable template: "Products" (headers + help row + example), "Lists" (valid values) and "How to". */
export async function buildTemplate(): Promise<Buffer> {
  const c = await editorContext();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Saint Roman Admin';
  const ws = wb.addWorksheet('Products', { views: [{ state: 'frozen', ySplit: 2 }] });
  ws.columns = IMPORT_COLUMNS.map((col) => ({ header: col.header + (col.required ? ' *' : ''), key: col.key, width: col.width ?? 16 }));
  const help = ws.addRow(Object.fromEntries(IMPORT_COLUMNS.map((col) => [col.key, col.help])));
  help.font = { italic: true, size: 9, color: { argb: 'FF7A6F66' } };
  help.alignment = { wrapText: true, vertical: 'top' };
  help.height = 60;
  ws.addRow(Object.fromEntries(IMPORT_COLUMNS.map((col) => [col.key, col.example])));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A1C1A' } };
  head.alignment = { vertical: 'middle' };
  head.height = 22;
  IMPORT_COLUMNS.forEach((col, i) => {
    if (col.required) ws.getCell(1, i + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8C6A3E' } };
  });

  const lists = wb.addWorksheet('Lists');
  lists.columns = [
    { header: 'Department', key: 'dept', width: 12 }, { header: 'Category', key: 'cat', width: 30 }, { header: 'Garment Types', key: 'gt', width: 60 },
    { header: 'Sizes', key: 'sizes', width: 50 }, { header: 'Fit Specs (Name: options)', key: 'attrs', width: 90 },
  ];
  lists.getRow(1).font = { bold: true };
  for (const cat of c.categories as any[]) {
    const dept = (c.departments as any[]).find((d) => d.id === cat.departmentId);
    lists.addRow({
      dept: dept?.label ?? '',
      cat: cat.label,
      gt: (c.garmentTypes as any[]).filter((g) => g.categoryId === cat.id).map((g) => g.label).join(', '),
      sizes: (cat.sizeSystemSizes ?? []).join(', '),
      attrs: (c.attributes as any[]).filter((a) => a.categoryId === cat.id).map((a) => `${a.label}${a.required ? ' *' : ''}: ${a.options?.length ? a.options.join(' / ') : a.inputType}`).join(' | '),
    });
  }
  lists.addRow({});
  lists.addRow({ dept: 'Return Rules', cat: (c.returnRules as any[]).map((r) => r.label).join(' / ') });
  lists.addRow({ dept: 'Brands', cat: c.brands.join(', ') });
  lists.eachRow((row) => (row.alignment = { wrapText: true, vertical: 'top' }));

  const how = wb.addWorksheet('How to');
  how.getColumn(1).width = 120;
  [
    'One row = one product. Delete the grey help row and the example row (or overwrite the example).',
    'Columns marked * are required for NEW products. To UPDATE a product, put its Style Code and only the cells you want to change; blank cells keep the current value.',
    'Colours: Name #HEX, comma separated, e.g. "Champagne #EDDDC9, Noir #1A1C1A". The first colour is the default.',
    'Stock: one number for every colour/size, or per item, e.g. "Champagne 34C: 8 | Noir 34C: 5" (unlisted items = 0).',
    `Photos: https links to JPG/PNG/WebP. They are copied into Saint Roman storage. Up to ${MAX_IMAGES_PER_GROUP} per colour, in the order the app swipes them. Google Drive links must be shared as "Anyone with the link".`,
    'Publish = Yes puts the product live only when everything required is filled in (including a main photo and the category Fit Specs); otherwise it is saved as a draft and the import report says what is missing.',
    'Upload the file in Products → Import from Excel. You will see a preview with errors per row before anything is saved.',
  ].forEach((t, i) => how.addRow([`${i + 1}. ${t}`]).alignment = { wrapText: true });

  return Buffer.from(await wb.xlsx.writeBuffer());
}
