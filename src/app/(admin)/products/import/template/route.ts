import { NextResponse } from 'next/server';
import { getAdmin } from '@/server/auth';
import { buildTemplate } from '@/server/repo/product-import';

export async function GET() {
  if (!(await getAdmin())) return new NextResponse('Unauthorized', { status: 401 });
  const buf = await buildTemplate();
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': 'attachment; filename="saint-roman-product-import-template.xlsx"',
      'cache-control': 'no-store',
    },
  });
}
