'use client'; // error pages must be Client Components

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

/**
 * Shown when a page crashes while rendering (a bug, not an API error: those are shown inside the page).
 * `retry` renders the page again.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error); // visible in the browser console (F12)
  }, [error]);

  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="text-muted-foreground">Please try again.</p>
      <Button onClick={() => retry()}>Try again</Button>
    </section>
  );
}
