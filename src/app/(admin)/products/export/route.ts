import { NextResponse, type NextRequest } from 'next/server';
import { getAdmin } from '@/server/auth';
import { listProducts } from '@/server/repo/products';
import { toCsv } from '@/lib/format';

export async function GET(req: NextRequest) {
  if (!(await getAdmin())) return new NextResponse('Unauthorized', { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const { rows } = await listProducts({ ...sp, page: 1, perPage: 5000 } as any);
  const out = rows.map((r: any) => ({
    style_code: r.styleCode, slug: r.slug, title: r.title, brand: r.brand, department: r.department, category: r.category,
    garment_type: r.garmentType, price: r.price, mrp: r.mrp, discount_percent: r.discountPercent, total_stock: r.totalStock,
    colours: (r.colors ?? []).map((c: any) => `${c.name} ${c.hex}`).join(' | '), status: r.status, live: r.isLive,
    active: r.isActive, new_in: r.isNew, featured: r.isFeatured, bestseller: r.isBestseller, offer: r.isOffer, updated_at: r.updatedAt?.toISOString?.() ?? r.updatedAt,
  }));
  const csv = toCsv(out, Object.keys(out[0] ?? { style_code: '' }));
  return new NextResponse(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="products-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
