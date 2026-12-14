import { NextResponse, type NextRequest } from 'next/server';
import { getAdmin } from '@/server/auth';
import { listVariants } from '@/server/repo/inventory';
import { toCsv } from '@/lib/format';

export async function GET(req: NextRequest) {
  if (!(await getAdmin())) return new NextResponse('Unauthorized', { status: 401 });
  const sp = req.nextUrl.searchParams;
  const { rows } = await listVariants({ q: sp.get('q') ?? undefined, state: (sp.get('state') as any) ?? undefined, perPage: 10000 });
  const csv = toCsv(
    rows.map((r: any) => ({ sku: r.sku, stock_qty: r.stockQty, low_stock_threshold: r.lowStockThreshold, product: r.title, style_code: r.styleCode, colour: r.color, size: r.size, active: r.isActive })),
    ['sku', 'stock_qty', 'low_stock_threshold', 'product', 'style_code', 'colour', 'size', 'active'],
  );
  return new NextResponse(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="inventory-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
