'use client';

import { useSyncExternalStore } from 'react';

/**
 * false while the page is plain HTML from the server, true once React is running in the browser
 * ("hydrated"). Before that, clicking a submit button would do an old-fashioned form submit that
 * puts every field — even the password — into the URL. SubmitButton uses this to stay disabled
 * until our onSubmit code is ready.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true, // in the browser
    () => false, // on the server
  );
}
