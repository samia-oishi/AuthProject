'use client';

import type { FormEventHandler, ReactNode } from 'react';
import { useHydrated } from '@/shared/hooks/useHydrated';

/**
 * Every form on the site. It adds three safety nets:
 *  - method="post": if the browser ever submitted it the old-fashioned way, the fields
 *    (passwords!) would go in the request body, never in the URL.
 *  - noValidate: the browser's own pop-up checks are off; zod shows nicer messages under the fields.
 *  - <fieldset disabled> until React is running: nobody can type or submit into the plain HTML
 *    version of the page, where typed text would be wiped and a submit would skip our code.
 */
export function Form({
  onSubmit,
  testId,
  children,
}: {
  onSubmit: FormEventHandler<HTMLFormElement>;
  testId?: string;
  children: ReactNode;
}) {
  const hydrated = useHydrated();
  return (
    <form method="post" noValidate onSubmit={onSubmit} data-testid={testId}>
      {/* min-w-0: browsers never shrink a fieldset below its contents, which breaks small screens. */}
      <fieldset disabled={!hydrated} className="flex min-w-0 flex-col gap-4">
        {children}
      </fieldset>
    </form>
  );
}
