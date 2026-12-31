'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ROUTES } from '@/shared/constants/routes';
import { clearPendingSignup, savePendingSignup, usePendingSignup } from '../../hooks/usePendingSignup';
import type { SignUpProblem } from '../../types/signup.component.types';
import { SIGNUP_IDS } from '../../utils/testids';
import { SignUpPresenter } from './SignUpPresenter';

/**
 * PAGE: everything /signup remembers and does (is the code window open? what happens after it?).
 * SignUpPresenter draws it: the form, the code dialog, and the "continue verifying" banner.
 */
export function SignUpPage() {
  const router = useRouter();
  const pendingEmail = usePendingSignup();
  const [dialog, setDialog] = useState<{ email: string } | null>(null);
  const [problem, setProblem] = useState<SignUpProblem | null>(null);
  const [formKey, setFormKey] = useState(0); // a new key = a new, empty form

  function closeDialog() {
    setDialog(null);
  }

  function focusEmail() {
    document.getElementById(SIGNUP_IDS.EMAIL)?.focus();
  }

  return (
    <SignUpPresenter
      pendingEmail={pendingEmail}
      dialogEmail={dialog?.email ?? null}
      problem={problem}
      formKey={formKey}
      onContinueVerifying={(email) => setDialog({ email })}
      onAccepted={(email) => {
        setProblem(null);
        savePendingSignup(email);
        setDialog({ email });
      }}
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
  );
}
