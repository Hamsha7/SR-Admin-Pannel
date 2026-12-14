'use client';
import { useActionState } from 'react';
import Link from 'next/link';
import { signIn, requestReset, setNewPassword } from './actions';
import { Field, Input } from '@/components/ui';
import { SubmitButton } from '@/components/client';

export function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const [state, action] = useActionState(signIn, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      {notice && <p className="rounded-lg bg-warn-bg p-3 text-sm text-warn">{notice}</p>}
      <input type="hidden" name="next" value={next ?? '/'} />
      <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required autoFocus /></Field>
      <Field label="Password" htmlFor="password"><Input id="password" name="password" type="password" autoComplete="current-password" required /></Field>
      {state?.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
      <SubmitButton>Sign in</SubmitButton>
      <Link href="/forgot-password" className="text-center text-xs text-ink-2 hover:text-ink">Forgot password?</Link>
    </form>
  );
}

export function ForgotForm() {
  const [state, action] = useActionState(requestReset, undefined);
  if (state?.ok) return <p className="text-sm text-ink-2">If that email belongs to an admin, a reset link is on its way. <Link className="underline" href="/login">Back to sign in</Link></p>;
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" required autoFocus /></Field>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      <SubmitButton>Send reset link</SubmitButton>
      <Link href="/login" className="text-center text-xs text-ink-2 hover:text-ink">Back to sign in</Link>
    </form>
  );
}

export function ResetForm() {
  const [state, action] = useActionState(setNewPassword, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="New password" htmlFor="password" hint="At least 10 characters"><Input id="password" name="password" type="password" autoComplete="new-password" required /></Field>
      <Field label="Confirm password" htmlFor="confirm"><Input id="confirm" name="confirm" type="password" autoComplete="new-password" required /></Field>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      <SubmitButton>Save password</SubmitButton>
    </form>
  );
}
