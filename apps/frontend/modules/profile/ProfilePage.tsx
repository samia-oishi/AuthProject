'use client';

import { useAuth } from '@/modules/signin/use-auth';
import { ProfileCard } from './ProfileCard';
import { PROFILE_PAGE_IDS } from '@/shared/testids';

/**
 * "/profile": the signed-in user's page: who you are, then the profile card.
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

      {/* key: another person signing in on this browser gets a fresh card, not the last one's open form. */}
      {user && <ProfileCard key={user.id} />}
    </section>
  );
}
