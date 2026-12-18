'use server';
import { revalidatePath } from 'next/cache';
import { assertCan } from '@/server/auth';
import { can } from '@/shared/permissions';
import { commitImport, previewImport, readTable, type ImportOutcome, type ImportPreview } from '@/server/repo/product-import';

const MAX_BYTES = 8 * 1024 * 1024;

async function fileFrom(form: FormData) {
  const f = form.get('file');
  if (!(f instanceof File) || f.size === 0) throw new Error('Choose an .xlsx or .csv file first.');
  if (f.size > MAX_BYTES) throw new Error('The file is larger than 8 MB. Split it, or remove embedded pictures (use photo links instead).');
  return readTable({ name: f.name, bytes: await f.arrayBuffer() });
}

export async function previewImportAction(form: FormData): Promise<ImportPreview> {
  try {
    const admin = await assertCan('catalog.write');
    if (!can(admin.role, 'catalog.price')) throw new Error('Your role can’t create products or set prices. Ask an admin to import.');
    return JSON.parse(JSON.stringify(await previewImport(await fileFrom(form))));
  } catch (e) {
    return { rows: [], unknownHeaders: [], error: (e as Error).message };
  }
}

export async function commitImportAction(form: FormData): Promise<{ results?: ImportOutcome[]; error?: string }> {
  try {
    const admin = await assertCan('catalog.write');
    if (!can(admin.role, 'catalog.price')) throw new Error('Your role can’t create products or set prices. Ask an admin to import.');
    const results = await commitImport(await fileFrom(form), admin);
    revalidatePath('/products');
    revalidatePath('/');
    return { results: JSON.parse(JSON.stringify(results)) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
