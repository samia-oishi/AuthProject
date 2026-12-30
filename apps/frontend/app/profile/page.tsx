import type { Metadata } from 'next';
import { ProfilePage } from '@/modules/profile/ProfilePage';

export const metadata: Metadata = { title: 'Your account · AuthProject' };

/** "/profile" — only for signed-in users (proxy.ts sends everyone else to /signin). */
export default function Page() {
  return <ProfilePage />;
}
