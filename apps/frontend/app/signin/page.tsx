import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignInPage } from '@/modules/signin/SignInPage';

export const metadata: Metadata = { title: 'Sign in · AuthProject' };

/**
 * "/signin". SignInPage reads the URL's ?query (useSearchParams). With Cache Components on, a
 * component that reads the URL must sit inside <Suspense>: the rest of the page is prepared in
 * advance, and this part is filled in the browser.
 */
export default function Page() {
  return (
    <Suspense>
      <SignInPage />
    </Suspense>
  );
}
