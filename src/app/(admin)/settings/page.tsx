import { requireAdmin } from '@/server/auth';
import { getSettings } from '@/server/repo/ops';
import { Card, PageHeader } from '@/components/ui';
import { can } from '@/shared/permissions';
import { SettingsForm } from './settings-form';

export const metadata = { title: 'Store settings' };

export default async function SettingsPage() {
  const admin = await requireAdmin();
  const s = await getSettings();
  return (
    <>
      <PageHeader title="Store settings" subtitle="Delivery fees, GST, gift wrap, support contacts and legal text. The app reads these from /v1/settings." />
      <Card><SettingsForm initial={JSON.parse(JSON.stringify(s))} canWrite={can(admin.role, 'settings.write')} /></Card>
    </>
  );
}
