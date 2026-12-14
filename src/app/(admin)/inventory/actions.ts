'use server';
import { revalidatePath } from 'next/cache';
import { assertCan } from '@/server/auth';
import { setStock } from '@/server/repo/inventory';
import { parseCsv } from '@/lib/format';

export async function updateStockAction(sku: string, stockQty: number, lowStockThreshold: number) {
  try {
    const admin = await assertCan('inventory.write');
    const r = await setStock([{ sku, stockQty, lowStockThreshold }], admin, 'manual');
    revalidatePath('/inventory');
    return r.invalid.length ? { error: 'Stock must be a whole number ≥ 0' } : {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** CSV with columns sku, stock_qty (optional low_stock_threshold). */
export async function importStockCsvAction(text: string) {
  try {
    const admin = await assertCan('inventory.write');
    const rows = parseCsv(text);
    if (!rows.length || !('sku' in rows[0]) || !('stock_qty' in rows[0])) return { error: 'The CSV needs a header row with columns: sku, stock_qty' };
    if (rows.length > 20000) return { error: 'Too many rows (max 20,000).' };
    const updates = rows.map((r) => ({
      sku: r.sku.toUpperCase(),
      stockQty: Number(r.stock_qty),
      lowStockThreshold: r.low_stock_threshold ? Number(r.low_stock_threshold) : undefined,
    }));
    const res = await setStock(updates, admin, 'csv_import');
    revalidatePath('/inventory');
    return { message: `Updated ${res.updated} SKUs.${res.unknown.length ? ` Unknown SKUs: ${res.unknown.slice(0, 10).join(', ')}${res.unknown.length > 10 ? '…' : ''}.` : ''}${res.invalid.length ? ` Invalid quantities: ${res.invalid.slice(0, 10).join(', ')}.` : ''}` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
