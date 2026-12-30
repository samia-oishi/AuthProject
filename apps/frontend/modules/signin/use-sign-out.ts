'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { toast } from 'sonner';
import { setCsrfToken } from '@/shared/csrf-token';
import { ROUTES } from '@/shared/routes';
import { announceAuthChange } from './auth-channel';
import { signOut } from './signin.api';

/**
 * "Sign out" from the header.
 *   const signOutMutation = useSignOut();  signOutMutation.mutate();
 * Only when the server confirms do we clear the browser side. If it fails (for example the
 * database is down → 503), we stay signed in and say so, so the user can try again.
 */
export function useSignOut() {
  const afterSignOut = useAfterSignOut();
  return useMutation({
    mutationFn: () => signOut(),
    onSuccess: () => afterSignOut(),
    onError: () => toast.error("Couldn't sign out, try again."),
  });
}

/**
 * Everything the browser must do once the session is gone, after "Sign out".
 *
 *   const afterSignOut = useAfterSignOut();
 *   afterSignOut('/signin?signedOut=1');
 */
export function useAfterSignOut() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useCallback(
    (goTo: string = `${ROUTES.SIGN_IN}?signedOut=1`) => {
      queryClient.clear(); // 1. forget every cached answer that belonged to this user
      setCsrfToken(null); // 2. the old token died with the session; a guest needs none
      announceAuthChange('signed-out'); // 3. tell the other tabs
      router.replace(goTo); // 4. leave the page (replace: Back won't return to it)
    },
    [queryClient, router],
  );
}
