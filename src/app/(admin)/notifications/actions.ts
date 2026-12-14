'use server';
import { revalidatePath } from 'next/cache';
import { assertCan } from '@/server/auth';
import { saveNotification, sendNotification } from '@/server/repo/notifications';
import { sql } from '@/server/db';
import { notificationSchema } from '@/shared/schemas';
import { fromLocalInput } from '@/lib/format';

export async function saveNotificationAction(id: string | null, f: Record<string, any>, mode: 'draft' | 'send' | 'schedule') {
  try {
    const admin = await assertCan('notifications.send');
    let target: any = null;
    if (f.targetType === 'product' && f.targetValue) target = { type: 'product', productId: f.targetValue };
    if (f.targetType === 'category' && f.targetValue) target = { type: 'category', category: f.targetValue, title: f.title };
    if (f.targetType === 'offers') target = { type: 'offers' };
    if (f.targetType === 'screen' && f.targetValue) target = { type: 'screen', screen: f.targetValue };
    const parsed = notificationSchema.safeParse({
      id: id ?? undefined, category: f.category, tag: f.tag ?? '', tagTone: f.tagTone || 'sand', title: f.title, body: f.body, imageMediaId: f.imageMediaId || null,
      target, audience: f.audience || 'all', sendPush: !!f.sendPush, scheduledAt: fromLocalInput(f.scheduledAt),
    });
    if (!parsed.success) return { error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
    if (mode === 'schedule' && (!parsed.data.scheduledAt || new Date(parsed.data.scheduledAt) <= new Date())) return { error: 'Pick a future time to schedule.' };
    await saveNotification(parsed.data, admin, mode);
    revalidatePath('/notifications');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function sendNowAction(id: string) {
  try {
    const admin = await assertCan('notifications.send');
    const r = await sendNotification(id, admin);
    revalidatePath('/notifications');
    return r.error ? { error: r.error } : {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function cancelNotificationAction(id: string) {
  try {
    await assertCan('notifications.send');
    await sql`update notifications set status = 'cancelled' where id = ${id} and status in ('draft','scheduled')`;
    revalidatePath('/notifications');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}
