import { ERROR_CODES } from '@repo/contracts/constants/error-codes';
import { MESSAGES } from '@repo/contracts/constants/messages';
import { SIGNUP } from '@repo/contracts/constants/variables';
import type { SignupBody } from '@repo/contracts/signup/signup.types';
import { db } from '@/shared/database/db';
import { profiles, users } from '@/shared/database/schema';
import { countRecentEmails, enqueueEmail, oldestRecentEmailAt } from '@/modules/signup/email-outbox.queries';
import {
  deleteOtpsForPending,
  deletePendingById,
  deletePendingByTokenHash,
  findActivePending,
  findActivePendingForUpdate,
  findNewestOtp,
  findProfileByUsername,
  incrementAttempts,
  insertOtp,
  insertPending,
} from '@/modules/signup/signup.queries';
import { findUserByEmail } from '@/shared/database/user.queries';
import { createError } from '@/shared/middleware/error.middleware';
import { clearSignupTokenCookie } from '@/shared/utils/cookie.utils';
import { isUniqueViolation } from '@/shared/utils/db-errors.utils';
import { hashPassword } from '@/shared/utils/password.utils';
import { generateOtp, generateToken, hashOtp, safeEqual, sha256 } from '@/shared/utils/security.utils';

/**
 * SIGN UP, file 3 of 4: the rules.
 *   signup()       the form was sent → save a waiting sign-up and queue the code email
 *   verifyEmail()  the code was typed → create the real account
 */

// ───────────────────────── 1. sign up ─────────────────────────

/**
 * Board, flow 1 — SIGN UP. The numbers ①②③ match the boxes on the board.
 * Returns the raw signup token; the controller puts it in the cookie.
 */
export async function signup(input: SignupBody & { existingSignupToken?: string }): Promise<{ rawSignupToken: string }> {
  const { email, password, username } = input;
  // ① "Input valid?" — already checked by validate(SignupBodySchema) before we got here.

  // ② "Email already registered?" → 409. Nothing is saved.
  if (await findUserByEmail(email)) {
    throw createError.conflict(ERROR_CODES.ACCOUNT_EXISTS, MESSAGES.ACCOUNT_EXISTS);
  }

  // "Username already taken?" → 409, shown under the username field. Nothing is saved.
  if (await findProfileByUsername(username)) {
    throw createError.conflict(ERROR_CODES.USERNAME_TAKEN, MESSAGES.USERNAME_TAKEN, {
      fields: { username: MESSAGES.USERNAME_TAKEN },
    });
  }

  // A password rule that needs two fields:
  if (password.toLowerCase() === email) {
    throw createError.badRequest(ERROR_CODES.BAD_REQUEST, MESSAGES.BAD_REQUEST, {
      fields: { password: MESSAGES.PASSWORD_EQUALS_EMAIL },
    });
  }

  // Board: "over 3 code emails per hour to this email" → 429. (Signing up again is how a
  // visitor gets a new code, so this also stops someone flooding an inbox.)
  await assertCodeEmailQuota(email);

  // ③ Slow work BEFORE the transaction (a transaction should be short: it holds locks).
  const rawSignupToken = generateToken();
  const code = generateOtp();
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const codeExpiresAt = new Date(now + SIGNUP.OTP_TTL_MS);

  // ③ ONE transaction: all four writes happen, or none do.
  await db.transaction(async (tx) => {
    // Replace THIS browser's old attempt, even if it used another email.
    if (input.existingSignupToken) await deletePendingByTokenHash(tx, sha256(input.existingSignupToken));

    // Save the sign-up. If another browser has one waiting for this email, it is overwritten:
    // the newest sign-up wins, and only its code will work.

    const pending = await insertPending(tx, {
      signupTokenHash: sha256(rawSignupToken),
      email,
      passwordHash,
      username,
      bio: input.bio ?? null,
      expiresAt: new Date(now + SIGNUP.PENDING_TTL_MS),
    });
    await deleteOtpsForPending(tx, pending.id); // an overwritten row's old code goes
    await insertOtp(tx, { pendingSignupId: pending.id, codeHash: hashOtp(code), expiresAt: codeExpiresAt });
    // The email is only QUEUED here. The worker sends it (and retries if Mailpit is down).
    await enqueueEmail(tx, { to: email, template: 'signup_otp', payload: { code, expiresAt: codeExpiresAt.toISOString() } });
  });

  return { rawSignupToken };
}

/** Refuse if this email already got 3 code emails in the last hour. */
async function assertCodeEmailQuota(email: string): Promise<void> {
  const HOUR = 60 * 60 * 1000;
  const sent = await countRecentEmails(email, 'signup_otp', HOUR);
  if (sent >= SIGNUP.MAX_CODE_EMAILS_PER_HOUR) {
    const oldest = await oldestRecentEmailAt(email, 'signup_otp', HOUR);
    const retryAfter = oldest ? Math.max(1, Math.ceil((oldest.getTime() + HOUR - Date.now()) / 1000)) : 3600;
    throw createError.tooManyRequests(ERROR_CODES.RATE_LIMITED, MESSAGES.RATE_LIMITED, { extra: { retryAfter } });
  }
}

// ───────────────────────── 2. verify the email ─────────────────────────

/**
 * What happened inside the transaction. We RETURN this instead of throwing inside the transaction,
 * because throwing would roll back the "attempts + 1" we need to keep.
 */
type VerifyOutcome =
  | { kind: 'expired' } // no such sign-up (or it expired)
  | { kind: 'wrong'; attemptsLeft: number } // wrong code, try again
  | { kind: 'too_many' } // 5th wrong code: sign-up deleted
  | { kind: 'verified' };

const expiredError = () =>
  createError.badRequest(ERROR_CODES.INVALID_OR_EXPIRED_CODE, MESSAGES.SIGNUP_EXPIRED, {
    clearCookies: [clearSignupTokenCookie],
  });

/** After a 409 the transaction rolled back, so delete this browser's sign-up separately. */
async function dropPending(tokenHash: string): Promise<void> {
  const pending = await findActivePending(tokenHash);
  if (pending) await deletePendingById(pending.id);
}

/** Board, flow 1 — VERIFY EMAIL (④ to ⑧). */
export async function verifyEmail(input: { code: string; signupToken?: string }): Promise<void> {
  // No cookie (expired, or the code was typed on another device) → start again.
  if (!input.signupToken) throw expiredError();
  const tokenHash = sha256(input.signupToken);

  let outcome: VerifyOutcome;
  try {
    outcome = await db.transaction(async (tx): Promise<VerifyOutcome> => {
      // ④ Find the pending sign-up and lock it.
      const pending = await findActivePendingForUpdate(tx, tokenHash);
      if (!pending) return { kind: 'expired' };

      // ⑤ Is the code right? Only the newest code counts, and it must not be expired.
      const otp = await findNewestOtp(pending.id, tx);
      const codeIsRight =
        otp !== undefined && otp.expiresAt.getTime() > Date.now() && safeEqual(hashOtp(input.code), otp.codeHash);

      if (!codeIsRight) {
        const attempts = await incrementAttempts(tx, pending.id);
        if (attempts >= SIGNUP.MAX_WRONG_CODES) {
          await deletePendingById(pending.id, tx); // board: 5th wrong code → start again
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
      await deletePendingById(pending.id, tx);
      return { kind: 'verified' };
    });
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
