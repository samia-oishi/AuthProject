import { eq } from 'drizzle-orm';
import { db, type DbOrTx } from '@/shared/database/db';
import { sessions, users } from '@/shared/database/schema';

/**
 * SIGN IN AND OUT, file 4 of 4: the database queries. The service calls these.
 */

/**
 * Looks up a session by the hash of its cookie, together with the user's email
 * (an "inner join": take the session row and the matching users row together).
 */
export async function findSessionWithUserByHash(sessionIdHash: string) {
  const [row] = await db
    .select({
      id: sessions.id,
      userId: sessions.userId,
      csrfSecret: sessions.csrfSecret,
      expiresAt: sessions.expiresAt,
      lastSeenAt: sessions.lastSeenAt,
      email: users.email,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.sessionIdHash, sessionIdHash))
    .limit(1);
  return row;
}

/** Records "this browser was active just now" (for the idle timeout). */
export async function touchSession(id: string): Promise<void> {
  await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, id));
}

/** Deletes one session. Returns how many rows were deleted (0 or 1). */
export async function deleteSessionById(id: string, client: DbOrTx = db): Promise<number> {
  const deleted = await client.delete(sessions).where(eq(sessions.id, id)).returning({ id: sessions.id });
  return deleted.length;
}
