'use client';

import { useAuth } from '@/modules/signin/use-auth';
import { Alert } from '@/shared/components/Alert';
import { ButtonLink } from '@/shared/components/Button';
import { ROUTES } from '@/shared/routes';
import { HOME_IDS } from '@/shared/testids';

/** The home page's main block. */
export function HomeHero() {
  const { user, error } = useAuth();

  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center gap-6 px-4 py-20 text-center">
      <h1 data-testid={HOME_IDS.TITLE} className="text-4xl font-bold tracking-tight">
        Your account, safely.
      </h1>
      <p className="text-lg text-muted">
        Sign up with your email, prove it with a code, and manage your account from one place.
      </p>

      {/* The session check failed: the API is down or unreachable. */}
      {error && (
        <Alert tone="danger" testId={HOME_IDS.API_ERROR}>
          {error.message}
        </Alert>
      )}

      {user ? (
        <ButtonLink href={ROUTES.PROFILE}>Go to your profile</ButtonLink>
      ) : (
        <div className="flex gap-3">
          <ButtonLink href={ROUTES.SIGN_UP}>Create an account</ButtonLink>
          <ButtonLink href={ROUTES.SIGN_IN} variant="secondary">
            Sign in
          </ButtonLink>
        </div>
      )}
    </section>
  );
}
