import { eq } from 'drizzle-orm';
import type { SessionUser } from '@repo/contracts/signin/session-info.types';
import { db } from '@/shared/database/db';
import { profiles } from '@/shared/database/schema';

/**
 * "Services" hold the rules of a feature. They don't know about req/res — they get plain
 * values and return plain values. That makes them easy to read and to reuse.
 */
export async function getSessionUser(user: { id: string; email: string }): Promise<SessionUser> {
  const [profile] = await db
    .select({ username: profiles.username })
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1);
  // Every account has a profile (made at verify). '' is only for an account created by hand
  // in the database without one.
  return { id: user.id, email: user.email, username: profile?.username ?? '' };
}
