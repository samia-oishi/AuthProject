'use client';

import { useQuery } from '@tanstack/react-query';
import { useHydrated } from '@/shared/hooks/useHydrated';
import { getSession } from '../services/signin-service';

/** The React Query "key" of the session. Anything that changes who is signed in refreshes it. */
export const SESSION_QUERY_KEY = ['session'] as const;

/**
 * Who is using the site right now?
 *
 *   const { user, isAuthenticated, isLoading } = useAuth();
 *
 * This is for SHOWING the right things (which header buttons). It is not security:
 * the backend checks the session on every request no matter what the page shows.
 */
export function useAuth() {
  const hydrated = useHydrated();
  const query = useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: getSession,
    staleTime: 30_000, // reuse the answer for 30 s before asking again
    refetchOnWindowFocus: true, // coming back to this tab? ask again (another tab may have signed out)
  });

  // The server's HTML can't know who you are, so it always says "still checking". React's first
  // drawing in the browser must match that HTML ("hydration"), even if the answer is already here.
  if (!hydrated) return { user: null, isAuthenticated: false, isLoading: true, error: null };

  const session = query.data; // null = a guest (the backend said 401)
  return {
    user: session?.user ?? null,
    isAuthenticated: Boolean(session),
    isLoading: query.isPending, // true until the first answer arrives
    error: query.error, // set when the API couldn't be reached
  };
}
