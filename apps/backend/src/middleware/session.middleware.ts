import type { RequestHandler } from 'express';
import { COOKIE_NAMES, SESSION } from '@repo/schema-types/constants/variables';
import { eq } from 'drizzle-orm';
import { db } from '@/data/db';
import { sessions, users } from '@/data/schema';
import { clearSessionCookie } from '@/utils/cookie.utils';
import { sha256 } from '@/utils/security.utils';
import { getCookie } from '@/utils/request.utils';

/**
 * Board: "EVERY REQUEST · session middleware".
 * Runs on every request (see app.ts), before CSRF and before the routes.
 *
 * It answers one question: "is this browser signed in?"
 *   yes → puts the session and user on res.locals
 *   no  → does nothing (the request continues as anonymous)
 * It never rejects a request by itself. Routes that need a user add requireAuth() → 401.
 */
export const loadSession: RequestHandler = async (req, res, next) => {
  const rawSessionId = getCookie(req, COOKIE_NAMES.SESSION);
  if (!rawSessionId) return next(); // no cookie → anonymous

  // Find the session by the hash of its cookie, together with the user's email
  // (an "inner join": take the session row and the matching users row together).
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
    .where(eq(sessions.sessionIdHash, sha256(rawSessionId)))
    .limit(1);
  const now = Date.now();

  // 1. Unknown ID (signed out, expired and cleaned up, rotated, or made up) → forget the cookie.
  if (!row) {
    clearSessionCookie(res);
    return next();
  }

  // 2. Absolute timeout passed (12 h after sign-in).
  // 3. Idle timeout passed (no request for 1 h).
  if (row.expiresAt.getTime() <= now || now - row.lastSeenAt.getTime() > SESSION.IDLE_TIMEOUT_MS) {
    await db.delete(sessions).where(eq(sessions.id, row.id));
    clearSessionCookie(res);
    return next();
  }

  // 4. Board: "last_seen_at touched max once a minute" — saves a database write on every request.
  if (now - row.lastSeenAt.getTime() > SESSION.TOUCH_INTERVAL_MS) {
    await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, row.id));
  }

  // 5. Signed in. Controllers can now use res.locals.session and res.locals.user.
  res.locals.session = {
    id: row.id,
    userId: row.userId,
    csrfSecret: row.csrfSecret,
    expiresAt: row.expiresAt,
    lastSeenAt: row.lastSeenAt,
  };
  res.locals.user = { id: row.userId, email: row.email };
  next();
  // If the database is down, the query above throws → errorHandler → 503 (board).
};
