'use client';

import Link from 'next/link';
import { useAuth } from '@/modules/auth/signin/hooks/useAuth';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ROUTES } from '@/shared/constants/routes';
import { HOME_IDS } from '@/shared/utils/testids';

/** The home page's main block. */
export function HomeHero() {
  const { error } = useAuth();

  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center gap-6 px-4 py-20 text-center">
      <h1 data-testid={HOME_IDS.TITLE} className="text-4xl font-bold tracking-tight">
        Your account, safely.
      </h1>
      <p className="text-lg text-muted-foreground">
        Sign up with your email, prove it with a code, and manage your account from one place.
      </p>

      {/* The session check failed: the API is down or unreachable. */}
      {error && (
        <Alert variant="destructive" data-testid={HOME_IDS.API_ERROR}>
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
      )}

      <div className="flex gap-3">
        <Button asChild>
          <Link href={ROUTES.SIGN_UP}>Create an account</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={ROUTES.SIGN_IN}>Sign in</Link>
        </Button>
      </div>
    </section>
  );
}
