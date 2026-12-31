'use client';

import Link from 'next/link';
import { useAuth } from '@/modules/auth/signin/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { ROUTES } from '@/shared/constants/routes';
import { HEADER_IDS } from '@/shared/utils/testids';

/**
 * The bar at the top of every page.
 *   still checking who you are → a grey placeholder (never the wrong buttons)
 *   visitor                    → Sign in + Register
 */
export function AppHeader() {
  const { isLoading } = useAuth();

  return (
    <header data-testid={HEADER_IDS.ROOT} className="border-b border-border bg-card">
      <nav className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
        <Link href={ROUTES.HOME} data-testid={HEADER_IDS.LOGO} className="text-lg font-bold text-primary">
          AuthProject
        </Link>

        {isLoading ? (
          <span
            data-testid={HEADER_IDS.LOADING}
            aria-label="Loading"
            className="h-9 w-32 animate-pulse rounded-lg bg-border"
          />
        ) : (
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost">
              <Link href={ROUTES.SIGN_IN} data-testid={HEADER_IDS.SIGN_IN_LINK}>Sign in</Link>
            </Button>
            <Button asChild>
              <Link href={ROUTES.SIGN_UP} data-testid={HEADER_IDS.REGISTER_LINK}>Register</Link>
            </Button>
          </div>
        )}
      </nav>
    </header>
  );
}
