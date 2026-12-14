'use server';
import { revalidatePath } from 'next/cache';
import { assertCan } from '@/server/auth';
import { deleteCoupon, saveCoupon } from '@/server/repo/promotions';
import { couponSchema } from '@/shared/schemas';
import { fromLocalInput } from '@/lib/format';

export async function saveCouponAction(id: string | null, f: Record<string, any>) {
  try {
    const admin = await assertCan('promotions.write');
    const num = (v: any) => (v === '' || v === undefined || v === null ? null : Number(v));
    const parsed = couponSchema.safeParse({
      id: id ?? undefined, code: f.code, discountType: f.discountType, amount: num(f.amount) ?? 0, percent: num(f.percent), discountText: f.discountText,
      minOrder: num(f.minOrder) ?? 0, maxDiscount: num(f.maxDiscount), description: f.description ?? '', startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt),
      usageLimit: num(f.usageLimit), perUserLimit: num(f.perUserLimit), isActive: !!f.isActive,
    });
    if (!parsed.success) return { error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
    await saveCoupon(parsed.data, admin);
    revalidatePath('/coupons');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function deleteCouponAction(id: string) {
  try {
    const admin = await assertCan('promotions.write');
    await deleteCoupon(id, admin);
    revalidatePath('/coupons');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}
