import { requireAdmin } from '@/server/auth';
import { PageHeader } from '@/components/ui';
import { MAX_IMPORT_ROWS } from '@/server/repo/product-import';
import { Importer } from './importer';

export const metadata = { title: 'Import products' };
// Big files download many photos; give the import up to 5 minutes on Vercel.
export const maxDuration = 300;

export default async function ImportPage() {
  await requireAdmin('catalog.price');
  return (
    <>
      <PageHeader
        title="Import products from Excel"
        crumbs={[{ href: '/products', label: 'Products' }, { label: 'Import' }]}
        subtitle={`Add or update up to ${MAX_IMPORT_ROWS} products at once from an .xlsx or .csv file. Nothing is saved until you confirm the preview.`}
      />
      <Importer />
    </>
  );
}
