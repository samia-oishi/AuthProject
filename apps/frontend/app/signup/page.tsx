import type { Metadata } from 'next';
import { SignUpPage } from '@/modules/auth/signup/components/pages/SignUpPage';

export const metadata: Metadata = { title: 'Create your account · AuthProject' };

/** "/signup" */
export default function Page() {
  return <SignUpPage />;
}
