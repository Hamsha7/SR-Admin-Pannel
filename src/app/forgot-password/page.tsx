import { AuthShell } from '../login/auth-shell';
import { ForgotForm } from '../login/form';

export default function Page() {
  return <AuthShell title="Reset password"><ForgotForm /></AuthShell>;
}
