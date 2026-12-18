'use server';
import { revalidatePath } from 'next/cache';
import { assertCan } from '@/server/auth';
import { sql } from '@/server/db';
import { deletePlacement, deleteSection, reorderSections, savePlacement, saveSection, toggleSection } from '@/server/repo/cms';
import { pageSectionSchema } from '@/shared/schemas';
import { fromLocalInput } from '@/lib/format';

/** The section form is flat; turn it into the stored shape. */
export async function saveSectionAction(page: string, id: string | null, f: Record<string, any>) {
  try {
    const admin = await assertCan('cms.write');
    let target: any = null;
    const tv = String(f.targetValue ?? '').trim();
    switch (f.targetType) {
      case 'category': target = { type: 'category', category: tv || 'all', title: String(f.targetTitle ?? f.title ?? '') }; break;
      case 'product': target = { type: 'product', productId: tv }; break;
      case 'collection': target = { type: 'collection', slug: tv }; break;
      case 'offers': target = { type: 'offers' }; break;
      case 'screen': target = { type: 'screen', screen: tv }; break;
      case 'url': target = { type: 'url', url: tv }; break;
    }
    if (target?.type === 'product') {
      const [p] = await sql`select 1 from products where slug = ${tv}`;
      if (!p) return { error: `No product with app id “${tv}”.` };
    }
    let productIds: string[] = [];
    const manual = String(f.manualProducts ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (manual.length) {
      const rows = await sql`select id, slug from products where slug = any(${manual}::text[])`;
      const missing = manual.filter((s) => !rows.some((r) => r.slug === s));
      if (missing.length) return { error: `Unknown product ids: ${missing.join(', ')}` };
      productIds = manual.map((s) => rows.find((r) => r.slug === s)!.id as string);
    }
    const productQuery = f.railMode === 'rule'
      ? { flag: f.railFlag || undefined, category: f.railCategory || undefined, department: f.railDepartment || undefined, limit: Number(f.railLimit || 8) }
      : null;
    const parsed = pageSectionSchema.safeParse({
      id: id ?? undefined, page, sectionType: f.sectionType, title: f.title || null, subtitle: f.subtitle || null, ctaLabel: f.ctaLabel || null,
      mediaId: f.mediaId || null, videoMediaId: f.videoMediaId || null, target, productQuery, productIds: f.railMode === 'manual' ? productIds : [],
      startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt), isActive: !!f.isActive, textInImage: !!f.textInImage,
    });
    if (!parsed.success) return { error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
    await saveSection(parsed.data, admin);
    revalidatePath(`/content/${page}`);
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function moveSectionAction(page: string, ids: string[], index: number, dir: -1 | 1) {
  try {
    const admin = await assertCan('cms.write');
    const j = index + dir;
    if (j < 0 || j >= ids.length) return {};
    const next = [...ids];
    [next[index], next[j]] = [next[j], next[index]];
    await reorderSections(page, next, admin);
    revalidatePath(`/content/${page}`);
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function toggleSectionAction(page: string, id: string, active: boolean) {
  try {
    const admin = await assertCan('cms.write');
    await toggleSection(id, active, admin);
    revalidatePath(`/content/${page}`);
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function deleteSectionAction(page: string, id: string) {
  try {
    const admin = await assertCan('cms.write');
    await deleteSection(id, admin);
    revalidatePath(`/content/${page}`);
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function savePlacementAction(id: string | null, f: Record<string, any>) {
  try {
    const admin = await assertCan('cms.write');
    if (!f.videoMediaId) return { error: 'Choose a video.' };
    if (!['home_featured', 'new_in', 'seasonal_offer'].includes(f.placement)) return { error: 'Choose a placement.' };
    await savePlacement({ id: id ?? undefined, videoMediaId: f.videoMediaId, placement: f.placement, title: f.title || null, startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt), isActive: !!f.isActive }, admin);
    revalidatePath('/videos');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function deletePlacementAction(id: string) {
  try {
    const admin = await assertCan('cms.write');
    await deletePlacement(id, admin);
    revalidatePath('/videos');
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}
