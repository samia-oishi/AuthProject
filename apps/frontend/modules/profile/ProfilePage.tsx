'use client';

import { useAuth } from '@/modules/signin/use-auth';
import { PROFILE_PAGE_IDS } from '@/shared/testids';

/**
 * "/profile": the signed-in user's page. For now it only says who you are.
 * The profile story (F0001-US-3) adds its card here.
 */
export function ProfilePage() {
  const { user } = useAuth();

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-12">
      <div>
        <h1 className="text-2xl font-bold">Your account</h1>
        <p data-testid={PROFILE_PAGE_IDS.SIGNED_IN_AS} className="text-sm text-muted">
          {user ? (
            <>
              Signed in as <strong className="text-ink">{user.email}</strong>
            </>
          ) : (
            'Loading…'
          )}
        </p>
      </div>
    </section>
  );
}
