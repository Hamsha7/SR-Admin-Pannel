'use server';
import { revalidatePath } from 'next/cache';
import { assertCan } from '@/server/auth';
import { decideReturn, deleteReview, moderateReview, saveReview, saveSettings, updateOrder, upsertAdmin } from '@/server/repo/ops';
import { z } from 'zod';
import { auth } from '@/providers/auth';
import { sql } from '@/server/db';
import { storeSettingsSchema } from '@/shared/schemas';
import { ORDER_STATUSES, ROLES } from '@/shared/constants';

export async function moderateReviewAction(id: string, status: 'approved' | 'rejected' | 'pending', reply?: string) {
  try {
    const admin = await assertCan('reviews.moderate');
    await moderateReview(id, status, reply ?? null, admin);
    revalidatePath('/reviews');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function updateOrderAction(id: string, f: Record<string, any>) {
  try {
    const admin = await assertCan('orders.write');
    if (f.status && !(ORDER_STATUSES as readonly string[]).includes(f.status)) return { error: 'Unknown status' };
    await updateOrder(id, { status: f.status, courierName: f.courierName || null, awb: f.awb || null }, admin);
    revalidatePath(`/orders/${id}`);
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function decideReturnAction(id: string, decision: 'approved' | 'rejected' | 'completed', note?: string) {
  try {
    const admin = await assertCan('orders.write');
    await decideReturn(id, decision, note ?? null, admin);
    revalidatePath('/returns');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function saveSettingsAction(f: Record<string, any>) {
  try {
    const admin = await assertCan('settings.write');
    const n = (v: any) => (v === '' || v === null || v === undefined ? null : Number(v));
    const parsed = storeSettingsSchema.safeParse({
      deliveryFeeStandard: n(f.deliveryFeeStandard) ?? 0, deliveryFeeExpress: n(f.deliveryFeeExpress) ?? 0, deliveryFeeSameday: n(f.deliveryFeeSameday) ?? 0,
      freeDeliveryThreshold: n(f.freeDeliveryThreshold), gstPercent: n(f.gstPercent) ?? 0, giftWrapPrice: n(f.giftWrapPrice) ?? 0,
      supportPhone: f.supportPhone || null, supportEmail: f.supportEmail || null, termsText: f.termsText ?? '', privacyText: f.privacyText ?? '',
      returnsText: f.returnsText ?? '', appMinVersion: f.appMinVersion || null,
      specTitleDescription: f.specTitleDescription ?? '', specTitleFabric: f.specTitleFabric ?? '', specTitleCare: f.specTitleCare ?? '',
      specTitleDelivery: f.specTitleDelivery ?? '', defaultDeliveryNote: f.defaultDeliveryNote ?? '', defaultFitNote: f.defaultFitNote ?? '',
    });
    if (!parsed.success) return { error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
    await saveSettings(parsed.data, admin);
    revalidatePath('/settings');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

const reviewSchema = z.object({
  productId: z.string().uuid('Choose a product'),
  authorName: z.string().trim().min(1, 'Name is required').max(80),
  city: z.string().trim().max(60).transform((v) => v || null),
  size: z.string().trim().max(20).transform((v) => v || null),
  shade: z.string().trim().max(40).transform((v) => v || null),
  rating: z.coerce.number().int().min(1, 'Rating 1–5').max(5, 'Rating 1–5'),
  headline: z.string().trim().max(120).transform((v) => v || null),
  text: z.string().trim().min(3, 'Review text is required').max(3000),
  verified: z.boolean(),
  status: z.enum(['pending', 'approved', 'rejected']),
  adminReply: z.string().trim().max(1000).transform((v) => v || null),
});

export async function saveReviewAction(id: string | null, f: Record<string, any>) {
  try {
    const admin = await assertCan('reviews.moderate');
    const parsed = reviewSchema.safeParse({
      productId: f.productId ?? '', authorName: f.authorName ?? '', city: f.city ?? '', size: f.size ?? '', shade: f.shade ?? '',
      rating: f.rating, headline: f.headline ?? '', text: f.text ?? '', verified: !!f.verified, status: f.status || 'approved', adminReply: f.adminReply ?? '',
    });
    if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join('; ') };
    await saveReview(id, parsed.data, admin);
    revalidatePath('/reviews');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function deleteReviewAction(id: string) {
  try {
    const admin = await assertCan('reviews.moderate');
    await deleteReview(id, admin);
    revalidatePath('/reviews');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Invite: creates the login (with a temporary password) and the admin role row. */
export async function saveAdminUserAction(userId: string | null, f: Record<string, any>) {
  try {
    const admin = await assertCan('users.manage');
    if (!(ROLES as readonly string[]).includes(f.role)) return { error: 'Pick a role' };
    if (f.role === 'owner' && admin.role !== 'owner') return { error: 'Only an owner can make another owner.' };
    if (userId === admin.id && (f.role !== admin.role || !f.isActive)) return { error: 'You can’t change your own role or deactivate yourself.' };
    let id = userId;
    const email = String(f.email ?? '').trim().toLowerCase();
    if (!id) {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'Enter a valid email' };
      if (String(f.password ?? '').length < 10) return { error: 'Temporary password must be at least 10 characters' };
      const r = await auth().createUser(email, f.password);
      if (r.error || !r.id) return { error: r.error ?? 'Could not create the login' };
      id = r.id;
    } else {
      const [target] = await sql`select role from admin_users where user_id = ${id}`;
      if (target?.role === 'owner' && admin.role !== 'owner') return { error: 'Only an owner can change an owner.' };
    }
    await upsertAdmin({ userId: id!, email: email || f.email, name: f.name ?? '', role: f.role, isActive: !!f.isActive }, admin);
    revalidatePath('/settings/users');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}
