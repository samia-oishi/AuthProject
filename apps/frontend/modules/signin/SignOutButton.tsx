'use client';

import { Button } from '@/shared/components/Button';
import { HEADER_IDS } from '@/shared/testids';
import { useSignOut } from './use-sign-out';

/** The header's "Sign out" button. It has no options: it ends this browser's session only. */
export function SignOutButton() {
  const signOut = useSignOut();
  return (
    <Button
      variant="secondary"
      data-testid={HEADER_IDS.SIGN_OUT_BUTTON}
      disabled={signOut.isPending}
      onClick={() => signOut.mutate()}
    >
      {signOut.isPending ? 'Signing out…' : 'Sign out'}
    </Button>
  );
}
