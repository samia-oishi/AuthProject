import { asc, eq, inArray } from 'drizzle-orm';
import { ERROR_CODES } from '@repo/contracts/constants/error-codes';
import { MESSAGES } from '@repo/contracts/constants/messages';
import { SESSION } from '@repo/contracts/constants/variables';
import type { SessionUser } from '@repo/contracts/signin/session-info.types';
import type { SignInBody } from '@repo/contracts/signin/sign-in.types';
import { db } from '@/shared/database/db';
import { profiles, sessions, users } from '@/shared/database/schema';
import { deleteSessionById } from '@/modules/signin/signin.queries';
import { findUserByEmail } from '@/shared/database/user.queries';
import { createError } from '@/shared/middleware/error.middleware';
import { burnPasswordCheckTime, verifyPassword } from '@/shared/utils/password.utils';
import { generateToken, makeCsrfToken, sha256 } from '@/shared/utils/security.utils';

/**
 * SIGN IN AND OUT, file 3 of 4: the rules.
 *   getSessionUser()  who is signed in?
 *   signIn()          check the password → rotateSession() makes a new session
 *   signOut()         delete the session
 */

// ───────────────────────── 1. who is signed in ─────────────────────────

/** Who is signed in: the user's id, email and username. */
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

// ───────────────────────── 2. sign in ─────────────────────────

/** Board: every failure gets exactly the same answer — so nobody can tell WHY it failed. */
const invalidCredentials = () => createError.unauthorized(ERROR_CODES.INVALID_CREDENTIALS, MESSAGES.INVALID_CREDENTIALS);

/**
 * Board, flow 2 — SIGN IN (② to ⑤). ① (CSRF + rate limit) already ran as middleware.
 * There is no lockout in this phase: the rate limits are what slow down password guessing.
 */
export async function signIn(
  input: SignInBody & { oldSessionId?: string; ip: string | null; userAgent: string | null },
) {
  const user = await findUserByEmail(input.email);

  // ② No such user → still spend the same time as a real password check, then fail.
  if (!user) {
    await burnPasswordCheckTime(input.password);
    throw invalidCredentials();
  }

  // ③ Check the password.
  if (!(await verifyPassword(user.passwordHash, input.password))) throw invalidCredentials();

  // ④ + ⑤ Create the new session (and delete this browser's old one), in one transaction.
  const rotated = await rotateSession({
    userId: user.id,
    oldSessionId: input.oldSessionId,
    ip: input.ip,
    userAgent: input.userAgent,
  });

  return { ...rotated, user: await getSessionUser(user) };
}

export type RotateInput = {
  userId: string;
  /** This browser's current session, if it already had one: it is deleted. */
  oldSessionId?: string;
  ip: string | null;
  userAgent: string | null;
};

/**
 * Board, FLOW 4 — ROTATE SESSION ID.
 * Called by a route AFTER the user proved who they are (password checked). Never by middleware.
 *
 * ① a brand-new random ID (never derived from the old one; only its hash is stored)
 * ② a new csrf_secret (old CSRF tokens stop working)
 * ③ ONE transaction: insert the new row + delete the old one(s).
 *    If anything fails, everything rolls back and the old session keeps working (board: "500 · Rolled back").
 * ④ the controller sets the cookie — only after the transaction committed.
 *
 * Why rotate? "Session fixation": if an attacker managed to plant a known session ID in your browser
 * before you signed in, they would be signed in as you afterwards. A fresh ID at sign-in kills that.
 */
export async function rotateSession(input: RotateInput) {
  const rawSessionId = generateToken(); // ①
  const csrfSecret = generateToken(); // ②
  const now = new Date();

  const session = await db.transaction(async (tx) => {
    const expiresAt = new Date(now.getTime() + SESSION.TTL_MS); // 12 h, however active the user is

    // Lock the user's row, so sign-ins for the same user take turns. Without this, several at the
    // same moment would all count the same sessions and together go over the limit of 10.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).for('update');

    // "Delete this browser's old session, if any"
    if (input.oldSessionId) await tx.delete(sessions).where(eq(sessions.id, input.oldSessionId));

    // "Already 10 sessions? → delete the oldest" (leave room for the new one)
    const existing = await tx
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, input.userId))
      .orderBy(asc(sessions.createdAt));
    const excess = existing.length - (SESSION.MAX_PER_USER - 1);
    if (excess > 0) {
      const oldestIds = existing.slice(0, excess).map((s) => s.id);
      await tx.delete(sessions).where(inArray(sessions.id, oldestIds));
    }

    const [row] = await tx
      .insert(sessions)
      .values({
        sessionIdHash: sha256(rawSessionId),
        userId: input.userId,
        csrfSecret,
        expiresAt,
        lastSeenAt: now,
        createdAt: now,
        ip: input.ip,
        userAgent: input.userAgent,
      })
      .returning();
    return row!;
  });

  return { rawSessionId, session, csrfToken: makeCsrfToken(csrfSecret) };
}

// ───────────────────────── 3. sign out ─────────────────────────

/**
 * Board, flow 3 — SIGN OUT. Deleting the row IS the sign-out: even a stolen copy of the cookie
 * stops working at that moment. Only this browser's session ends; other browsers stay signed in.
 * If the database is down this throws → 503, and the controller does NOT clear the cookie,
 * so the user can simply try again (board ④).
 */
export async function signOut(sessionId: string): Promise<void> {
  await deleteSessionById(sessionId);
}
