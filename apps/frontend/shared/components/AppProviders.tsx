'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { AuthSync } from '@/modules/signin/auth-channel';
import { isApiError } from '@/shared/api-error';

/**
 * Wraps the whole app (see app/layout.tsx) with:
 *  - React Query: fetches data, caches it, and shares it between components
 *  - Toaster: the small pop-up messages ("Profile saved.")
 *  - AuthSync: keeps every open tab in step when you sign in or out
 */
export function AppProviders({ children }: { children: ReactNode }) {
  // useState(() => …) creates the client ONCE per browser tab, not on every render.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Retry once for network/server trouble, never for a 4xx answer (it won't change).
            retry: (failureCount, error) => !(isApiError(error) && error.status < 500) && failureCount < 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthSync />
      {children}
      <Toaster position="top-center" richColors closeButton />
      <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-right" />
    </QueryClientProvider>
  );
}
