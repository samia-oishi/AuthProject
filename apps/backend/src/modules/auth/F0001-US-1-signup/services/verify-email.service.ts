import { ERROR_CODES } from '@repo/schema-types/constants/error-codes';
import { MESSAGES } from '@repo/schema-types/constants/messages';
import { SIGNUP } from '@repo/schema-types/constants/variables';
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { db } from '@/data/db';
import { otpCodes, pendingSignups, profiles, users } from '@/data/schema';
import { createError } from '@/middleware/error.middleware';
import { clearSignupTokenCookie } from '@/utils/cookie.utils';
import { isUniqueViolation } from '@/utils/db-errors.utils';
import { hashOtp, safeEqual, sha256 } from '@/utils/security.utils';

const expiredError = () =>
  createError.badRequest(ERROR_CODES.INVALID_OR_EXPIRED_CODE, MESSAGES.SIGNUP_EXPIRED, {
    clearCookies: [clearSignupTokenCookie],
  });

/** Matches the pending sign-up of this cookie, if it hasn't expired. */
const isActiveSignup = (tokenHash: string) =>
  and(eq(pendingSignups.signupTokenHash, tokenHash), gt(pendingSignups.expiresAt, new Date()));

/** After a 409 the transaction rolled back, so delete this browser's sign-up separately. */
async function dropPending(tokenHash: string): Promise<void> {
  await db.delete(pendingSignups).where(isActiveSignup(tokenHash));
}

/** Board, flow 1 — VERIFY EMAIL (④ to ⑧). */
export async function verifyEmailService(input: { code: string; signupToken?: string }): Promise<void> {
  // No cookie (expired, or the code was typed on another device) → start again.
  if (!input.signupToken) throw expiredError();
  const tokenHash = sha256(input.signupToken);

  let outcome: VerifyOutcome;
  try {
    outcome = await checkCodeAndCreateAccount(tokenHash, hashOtp(input.code)); // ④ ⑤ ⑥, in one transaction
  } catch (error) {
    // ⑦ The email got an account after this sign-up (rare: there is only one waiting sign-up per email,
    //    but a race is still possible). The UNIQUE rule on users.email stopped us and the transaction
    //    rolled back. Clean up this sign-up and answer 409.
    if (isUniqueViolation(error, 'users_email_unique')) {
      await dropPending(tokenHash);
      throw createError.conflict(ERROR_CODES.ACCOUNT_EXISTS, MESSAGES.ACCOUNT_EXISTS, {
        clearCookies: [clearSignupTokenCookie],
      });
    }
    // Someone else took the username after this sign-up began (the UNIQUE rule on
    // profiles.username). Nothing was created; the visitor signs up again with another one.
    if (isUniqueViolation(error, 'profiles_username_unique')) {
      await dropPending(tokenHash);
      throw createError.conflict(ERROR_CODES.USERNAME_TAKEN, MESSAGES.USERNAME_TAKEN_AT_VERIFY, {
        clearCookies: [clearSignupTokenCookie],
      });
    }
    throw error;
  }

  // The transaction has committed — NOW it's safe to throw.
  if (outcome.kind === 'expired') throw expiredError();
  if (outcome.kind === 'too_many') {
    throw createError.badRequest(ERROR_CODES.INVALID_OR_EXPIRED_CODE, MESSAGES.TOO_MANY_WRONG_CODES, {
      clearCookies: [clearSignupTokenCookie],
    });
  }
  if (outcome.kind === 'wrong') {
    throw createError.badRequest(ERROR_CODES.WRONG_CODE, MESSAGES.WRONG_CODE, {
      extra: { attemptsLeft: outcome.attemptsLeft },
    });
  }
  // ⑧ verified → the controller clears the cookie and answers 200. No auto sign-in (board).
}

/**
 * What happened inside the transaction. We RETURN this instead of throwing inside the transaction,
 * because throwing would roll back the "attempts + 1" we need to keep.
 */
type VerifyOutcome =
  | { kind: 'expired' } // no such sign-up (or it expired)
  | { kind: 'wrong'; attemptsLeft: number } // wrong code, try again
  | { kind: 'too_many' } // 5th wrong code: sign-up deleted
  | { kind: 'verified' };

/** Checks the code and, if it is right, creates the account and its profile. All in ONE transaction. */
async function checkCodeAndCreateAccount(tokenHash: string, codeHash: string): Promise<VerifyOutcome> {
  return db.transaction(async (tx): Promise<VerifyOutcome> => {
    // ④ Find the pending sign-up and LOCK it until the transaction ends (SELECT … FOR UPDATE).
    //    If two "verify" requests arrive at once, the second waits for the first to finish,
    //    so the same code can never create two accounts.
    const [pending] = await tx.select().from(pendingSignups).where(isActiveSignup(tokenHash)).limit(1).for('update');
    if (!pending) return { kind: 'expired' };

    // ⑤ Is the code right? Only the newest code counts, and it must not be expired.
    const [otp] = await tx
      .select()
      .from(otpCodes)
      .where(eq(otpCodes.pendingSignupId, pending.id))
      .orderBy(desc(otpCodes.createdAt))
      .limit(1);
    const codeIsRight =
      otp !== undefined && otp.expiresAt.getTime() > Date.now() && safeEqual(codeHash, otp.codeHash);

    if (!codeIsRight) {
      // attempts = attempts + 1, done by Postgres itself, which returns the new number.
      const [updated] = await tx
        .update(pendingSignups)
        .set({ attempts: sql`${pendingSignups.attempts} + 1` })
        .where(eq(pendingSignups.id, pending.id))
        .returning({ attempts: pendingSignups.attempts });
      const attempts = updated?.attempts ?? 0;
      if (attempts >= SIGNUP.MAX_WRONG_CODES) {
        await tx.delete(pendingSignups).where(eq(pendingSignups.id, pending.id)); // board: 5th wrong code → start again
        return { kind: 'too_many' };
      }
      return { kind: 'wrong', attemptsLeft: SIGNUP.MAX_WRONG_CODES - attempts };
    }

    // ⑥ Right code: create the real account (the password was hashed at sign-up) and its profile
    //    from the fields typed at sign-up, then drop the pending row. All in this one transaction.
    const [user] = await tx
      .insert(users)
      .values({ email: pending.email, passwordHash: pending.passwordHash })
      .returning({ id: users.id });
    await tx.insert(profiles).values({
      userId: user!.id,
      username: pending.username,
      bio: pending.bio,
    });
    await tx.delete(pendingSignups).where(eq(pendingSignups.id, pending.id));
    return { kind: 'verified' };
  });
}
