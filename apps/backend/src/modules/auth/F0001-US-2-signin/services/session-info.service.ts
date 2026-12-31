import type { SessionUser } from '@repo/schema-types/signin/session-info.types';
import { eq } from 'drizzle-orm';
import { db } from '@/data/db';
import { profiles } from '@/data/schema';

/** Who is signed in: the user's id, email and username. */
export async function sessionInfoService(user: { id: string; email: string }): Promise<SessionUser> {
  const [profile] = await db
    .select({ username: profiles.username })
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1);
  // Every account has a profile (made at verify). '' is only for an account created by hand
  // in the database without one.
  return { id: user.id, email: user.email, username: profile?.username ?? '' };
}
