'use client';

import { useEffect, useState } from 'react';
import { useSignedOutHandler } from '@/modules/signin/use-sign-out';
import { Alert } from '@/shared/components/Alert';
import { Button } from '@/shared/components/Button';
import { Card } from '@/shared/components/Card';
import { errorMessage } from '@/shared/form-errors';
import { useProfile } from './use-profile';
import { PROFILE_IDS } from './testids';
import { ProfileForm } from './ProfileForm';

/**
 * The "Profile" card on /profile:
 *   loading  → "Loading…"
 *   loaded   → the values, with an Edit button (the profile was made at sign-up)
 *   editing  → the edit form
 */
export function ProfileCard() {
  const { data, isPending, error } = useProfile();
  const [editing, setEditing] = useState(false);
  const handleSignedOut = useSignedOutHandler();

  // The session ended while you were on another page → "Your session expired" on the sign-in page.
  useEffect(() => {
    if (error) handleSignedOut(error);
  }, [error, handleSignedOut]);

  if (isPending) {
    return (
      <Card title="Profile" testId={PROFILE_IDS.CARD}>
        <p className="text-sm text-muted">Loading…</p>
      </Card>
    );
  }
  if (error) {
    return (
      <Card title="Profile" testId={PROFILE_IDS.CARD}>
        <Alert tone="danger">{errorMessage(error)}</Alert>
      </Card>
    );
  }

  const profile = data.profile;

  return (
    <Card title="Profile" testId={PROFILE_IDS.CARD}>
      {editing ? (
        <ProfileForm existing={profile} onDone={() => setEditing(false)} />
      ) : (
        <div className="flex flex-col gap-3">
          <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
            <dt className="text-muted">Username</dt>
            <dd data-testid={PROFILE_IDS.USERNAME_VALUE}>@{profile.username}</dd>
            <dt className="text-muted">Bio</dt>
            {/* Plain text: React turns "<script>" into harmless characters. Never use dangerouslySetInnerHTML. */}
            <dd data-testid={PROFILE_IDS.BIO_VALUE} className="whitespace-pre-wrap">
              {profile.bio ?? <span className="text-muted">No bio yet.</span>}
            </dd>
          </dl>
          <div>
            <Button variant="secondary" onClick={() => setEditing(true)} data-testid={PROFILE_IDS.EDIT}>
              Edit
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
