'use client';

import { Button } from '@/components/ui/button';
import { ERROR_PAGE_IDS } from '@/shared/utils/testids';

/** Reloads the page the user asked for. If the backend is back, they now get the real page. */
export function TryAgainButton() {
  return (
    <Button data-testid={ERROR_PAGE_IDS.TRY_AGAIN} onClick={() => window.location.reload()}>
      Try again
    </Button>
  );
}
