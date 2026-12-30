'use client';

import Link from 'next/link';
import { SignOutButton } from '@/modules/signin/SignOutButton';
import { useAuth } from '@/modules/signin/use-auth';
import { ButtonLink } from '@/shared/components/Button';
import { ROUTES } from '@/shared/routes';
import { HEADER_IDS } from '@/shared/testids';

/**
 * The bar at the top of every page.
 *   still checking who you are → a grey placeholder (never the wrong buttons)
 *   signed in                  → Profile + Sign out
 *   visitor                    → Sign in + Register
 */
export function AppHeader() {
  const { user, isLoading } = useAuth();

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
            className="h-9 w-32 animate-pulse rounded-lg bg-line"
          />
        ) : user ? (
          <div className="flex items-center gap-2">
            <ButtonLink href={ROUTES.PROFILE} variant="ghost" data-testid={HEADER_IDS.PROFILE_LINK}>
              Profile
            </ButtonLink>
            <SignOutButton />
          </div>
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
