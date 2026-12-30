'use client';

import Link from 'next/link';
import { useAuth } from '@/modules/signin/use-auth';
import { ButtonLink } from '@/shared/components/Button';
import { ROUTES } from '@/shared/routes';
import { HEADER_IDS } from '@/shared/testids';

/**
 * The bar at the top of every page.
 *   still checking who you are → a grey placeholder circle (never the wrong buttons)
 *   visitor                    → Sign in + Register
 */
export function AppHeader() {
  const { isLoading } = useAuth();

  return (
    <header data-testid={HEADER_IDS.ROOT} className="border-b border-line bg-surface">
      <nav className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
        <Link href={ROUTES.HOME} data-testid={HEADER_IDS.LOGO} className="text-lg font-bold text-brand">
          AuthProject
        </Link>

        {isLoading ? (
          <span
            data-testid={HEADER_IDS.LOADING}
            aria-label="Loading"
            className="h-9 w-9 animate-pulse rounded-full bg-line"
          />
        ) : (
          <div className="flex items-center gap-2">
            <ButtonLink href={ROUTES.SIGN_IN} variant="ghost" data-testid={HEADER_IDS.SIGN_IN_LINK}>
              Sign in
            </ButtonLink>
            <ButtonLink href={ROUTES.SIGN_UP} data-testid={HEADER_IDS.REGISTER_LINK}>
              Register
            </ButtonLink>
          </div>
        )}
      </nav>
    </header>
  );
}
