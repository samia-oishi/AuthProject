import type { Metadata } from 'next';
import { TryAgainButton } from '@/components/TryAgainButton';
import { ERROR_PAGE_IDS } from '@/shared/utils/testids';

export const metadata: Metadata = { title: 'Try again in a minute · AuthProject' };

/** Shown when the backend is down. From F0001-US-2, proxy.ts also shows it (with status 503) for private pages. */
export default function ServiceUnavailablePage() {
  return (
    <section
      data-testid={ERROR_PAGE_IDS.SERVICE_UNAVAILABLE}
      className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center"
    >
      <h1 className="text-2xl font-bold">We can&apos;t reach the server</h1>
      <p className="text-muted-foreground">Something went wrong on our side. Try again in a minute.</p>
      <TryAgainButton />
    </section>
  );
}
