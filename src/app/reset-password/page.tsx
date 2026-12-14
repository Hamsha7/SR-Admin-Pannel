import { AuthShell } from '../login/auth-shell';
import { ResetForm } from '../login/form';

export default function Page() {
  return <AuthShell title="Choose a new password"><ResetForm /></AuthShell>;
}
