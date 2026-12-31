'use client';

import { useQuery } from '@tanstack/react-query';
import { getSession } from './signin.api';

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
  const query = useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: getSession,
    staleTime: 30_000, // reuse the answer for 30 s before asking again
    refetchOnWindowFocus: true, // coming back to this tab? ask again (another tab may have signed out)
  });

  const session = query.data; // null = a guest (the backend said 401)
  return {
    user: session?.user ?? null,
    isAuthenticated: Boolean(session),
    isLoading: query.isPending, // true until the first answer arrives
    error: query.error, // set when the API couldn't be reached
  };
}
