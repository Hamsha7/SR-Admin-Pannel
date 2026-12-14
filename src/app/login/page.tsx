import { AuthShell } from './auth-shell';
import { LoginForm } from './form';

export const metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string }> }) {
  const sp = await searchParams;
  return (
    <AuthShell title="Atelier Admin">
      <LoginForm next={sp.next} notice={sp.expired ? 'Your session ended after 12 hours. Please sign in again.' : undefined} />
    </AuthShell>
  );
}
