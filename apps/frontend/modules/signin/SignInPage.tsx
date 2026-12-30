'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MESSAGES } from '@repo/contracts/constants/messages';
import { Alert } from '@/shared/components/Alert';
import { ROUTES } from '@/shared/routes';
import { SIGNIN_IDS } from './testids';
import { SignInForm } from './SignInForm';

/** Why the user was sent here: ?verified=1 → a green "Email verified" banner, and so on. */
const BANNERS = [
  { param: 'verified', tone: 'success', text: MESSAGES.EMAIL_VERIFIED },
  { param: 'signedOut', tone: 'success', text: MESSAGES.SIGNED_OUT },
  { param: 'expired', tone: 'info', text: 'Your session expired. Please sign in again.' },
] as const;

/** Everything on /signin. Reads the URL's ?query, so app/signin/page.tsx wraps it in <Suspense>. */
export function SignInPage() {
  const params = useSearchParams();
  const banner = BANNERS.find((b) => params.get(b.param) === '1');
  const email = params.get('email') ?? '';

  return (
    <section className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <div>
        <h1 className="text-2xl font-bold">Sign in</h1>
        <p className="text-sm text-muted">
          New here?{' '}
          <Link href={ROUTES.SIGN_UP} className="font-medium text-brand hover:underline">
            Create an account
          </Link>
        </p>
      </div>

      {banner && (
        <Alert tone={banner.tone} testId={SIGNIN_IDS.BANNER}>
          {banner.text}
        </Alert>
      )}

      {/* key: a new email in the URL = a fresh form, so the email box is filled in. */}
      <SignInForm key={email} initialEmail={email} returnTo={params.get('returnTo')} />
    </section>
  );
}
