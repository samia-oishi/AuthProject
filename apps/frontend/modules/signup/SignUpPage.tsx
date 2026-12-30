'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/shared/components/Alert';
import { Button } from '@/shared/components/Button';
import { ROUTES } from '@/shared/routes';
import { clearPendingSignup, savePendingSignup, usePendingSignup } from './pending-signup';
import { SIGNUP_IDS } from './testids';
import { OtpDialog } from './OtpDialog';
import { SignUpForm } from './SignUpForm';

type Problem = { message: string; signInLink?: boolean };

/** Everything on /signup: the form, the code dialog, and the "continue verifying" banner. */
export function SignUpPage() {
  const router = useRouter();
  const pendingEmail = usePendingSignup();
  const [dialog, setDialog] = useState<{ email: string } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [formKey, setFormKey] = useState(0); // a new key = a new, empty form

  function closeDialog() {
    setDialog(null);
  }

  function focusEmail() {
    document.getElementById(SIGNUP_IDS.EMAIL)?.focus();
  }

  return (
    <section className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <div>
        <h1 className="text-2xl font-bold">Create your account</h1>
        <p className="text-sm text-muted">
          Already have one?{' '}
          <Link href={ROUTES.SIGN_IN} className="font-medium text-brand hover:underline">
            Sign in
          </Link>
        </p>
      </div>

      {/* After a refresh (or "Leave"), the sign-up is still waiting for its code. */}
      {pendingEmail && !dialog && (
        <Alert tone="info" testId={SIGNUP_IDS.CONTINUE_VERIFYING}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              A code was sent to <strong>{pendingEmail}</strong>.
            </span>
            <Button variant="secondary" onClick={() => setDialog({ email: pendingEmail })}>
              Continue verifying
            </Button>
          </div>
        </Alert>
      )}

      {problem && (
        <Alert tone="danger">
          {problem.message}{' '}
          {problem.signInLink && (
            <Link href={ROUTES.SIGN_IN} className="font-medium underline">
              Sign in
            </Link>
          )}
        </Alert>
      )}

      <SignUpForm
        key={formKey}
        onAccepted={(email) => {
          setProblem(null);
          savePendingSignup(email);
          setDialog({ email });
        }}
      />

      {dialog && (
        <OtpDialog
          email={dialog.email}
          onVerified={() => {
            clearPendingSignup();
            closeDialog();
            setFormKey((key) => key + 1); // Next.js keeps this page in memory: don't leave the password in it
            router.replace(`${ROUTES.SIGN_IN}?verified=1`);
          }}
          onRestart={(message) => {
            clearPendingSignup();
            closeDialog();
            setProblem({ message });
          }}
          onAccountExists={() => {
            clearPendingSignup();
            closeDialog();
            setProblem({ message: 'This email was verified in another browser. Please sign in.', signInLink: true });
          }}
          onWrongEmail={() => {
            clearPendingSignup();
            closeDialog();
            setTimeout(focusEmail); // after the dialog has closed
          }}
          onLeave={closeDialog}
        />
      )}
    </section>
  );
}
