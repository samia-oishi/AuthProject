import Link from 'next/link';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ROUTES } from '@/shared/constants/routes';
import type { SignUpPresenterProps } from '../../types/signup.component.types';
import { SIGNUP_IDS } from '../../utils/testids';
import { OtpDialog } from '../(dialog)/OtpDialog';
import { SignUpForm } from '../(form)/SignUpForm';

/** PRESENTER: only the layout of /signup. Everything it shows or calls comes in as props from SignUpPage. */
export function SignUpPresenter({
  pendingEmail,
  dialogEmail,
  problem,
  formKey,
  onContinueVerifying,
  onAccepted,
  onVerified,
  onRestart,
  onAccountExists,
  onWrongEmail,
  onLeave,
}: SignUpPresenterProps) {
  return (
    <section className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <div>
        <h1 className="text-2xl font-bold">Create your account</h1>
        <p className="text-sm text-muted-foreground">
          Already have one?{' '}
          <Link href={ROUTES.SIGN_IN} className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </div>

      {/* After a refresh (or "Leave"), the sign-up is still waiting for its code. */}
      {pendingEmail && !dialogEmail && (
        <Alert variant="info" data-testid={SIGNUP_IDS.CONTINUE_VERIFYING}>
          <AlertDescription>
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <span>
                A code was sent to <strong>{pendingEmail}</strong>.
              </span>
              <Button variant="outline" onClick={() => onContinueVerifying(pendingEmail)}>
                Continue verifying
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {problem && (
        <Alert variant="destructive">
          <AlertDescription>
            <p>
              {problem.message}{' '}
              {problem.signInLink && (
                <Link href={ROUTES.SIGN_IN} className="font-medium underline">
                  Sign in
                </Link>
              )}
            </p>
          </AlertDescription>
        </Alert>
      )}

      <SignUpForm key={formKey} onAccepted={onAccepted} />

      {dialogEmail && (
        <OtpDialog
          email={dialogEmail}
          onVerified={onVerified}
          onRestart={onRestart}
          onAccountExists={onAccountExists}
          onWrongEmail={onWrongEmail}
          onLeave={onLeave}
        />
      )}
    </section>
  );
}
