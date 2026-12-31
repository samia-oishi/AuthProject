import { ERROR_CODES } from '@repo/schema-types/constants/error-codes';
import { MESSAGES } from '@repo/schema-types/constants/messages';
import { SIGNUP } from '@repo/schema-types/constants/variables';
import type { SignUpPayloadValidationSchemaType } from '@repo/schema-types/signup/sign-up.types';
import { and, count, eq, gt } from 'drizzle-orm';
import { db } from '@/data/db';
import { emailOutbox, otpCodes, pendingSignups, profiles, users } from '@/data/schema';
import { createError } from '@/middleware/error.middleware';
import { hashPassword } from '@/utils/password.utils';
import { generateOtp, generateToken, hashOtp, sha256 } from '@/utils/security.utils';

/**
 * Board, flow 1 — SIGN UP. The numbers ①②③ match the boxes on the board.
 * Returns the raw signup token; the controller puts it in the cookie.
 */
export async function signUpService(input: SignUpPayloadValidationSchemaType & { existingSignupToken?: string }): Promise<{ rawSignupToken: string }> {
  const { email, password, username } = input;
  // ① "Input valid?" — already checked by validate(SignUpPayloadValidationSchema) before we got here.

  // ② "Email already registered?" → 409. Nothing is saved.
  const [existingUser] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existingUser) {
    throw createError.conflict(ERROR_CODES.ACCOUNT_EXISTS, MESSAGES.ACCOUNT_EXISTS);
  }

  // "Username already taken?" → 409, shown under the username field. Nothing is saved.
  const [usernameOwner] = await db
    .select({ userId: profiles.userId })
    .from(profiles)
    .where(eq(profiles.username, username))
    .limit(1);
  if (usernameOwner) {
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
  const newSignup = {
    signupTokenHash: sha256(rawSignupToken),
    email,
    passwordHash,
    username,
    bio: input.bio ?? null,
    expiresAt: new Date(now + SIGNUP.PENDING_TTL_MS),
  };

  // ③ Save it all in ONE transaction: all the writes happen, or none do.
  await db.transaction(async (tx) => {
    // Replace THIS browser's old attempt, even if it used another email (its codes go too, thanks to CASCADE).
    if (input.existingSignupToken) {
      await tx.delete(pendingSignups).where(eq(pendingSignups.signupTokenHash, sha256(input.existingSignupToken)));
    }

    // Save the sign-up. There is one waiting sign-up per email: if another browser already has one,
    // ON CONFLICT … DO UPDATE overwrites that row in place, so the newest sign-up wins and the old
    // cookie stops working. Postgres does this in one step, so two at the same moment can't both insert.
    const [pending] = await tx
      .insert(pendingSignups)
      .values(newSignup)
      .onConflictDoUpdate({
        target: pendingSignups.email,
        set: { ...newSignup, attempts: 0, createdAt: new Date() },
      })
      .returning({ id: pendingSignups.id });
    const pendingSignupId = pending!.id; // "!" = "I know this exists": an INSERT … RETURNING always returns the row

    // An overwritten row's old code goes, then the new code is saved.
    await tx.delete(otpCodes).where(eq(otpCodes.pendingSignupId, pendingSignupId));
    await tx.insert(otpCodes).values({ pendingSignupId, codeHash: hashOtp(code), expiresAt: codeExpiresAt });

    // The email is only QUEUED here. The worker sends it (and retries if Mailpit is down).
    // It uses `tx` too, so the email exists only if everything else was saved.
    await tx.insert(emailOutbox).values({
      toEmail: email,
      template: 'signup_otp',
      payload: { code, expiresAt: codeExpiresAt.toISOString() },
    });
  });

  return { rawSignupToken };
}

/** Refuse if this email already got 3 code emails in the last hour. */
async function assertCodeEmailQuota(email: string): Promise<void> {
  const HOUR = 60 * 60 * 1000;
  const recentCodeEmails = and(
    eq(emailOutbox.toEmail, email),
    eq(emailOutbox.template, 'signup_otp'),
    gt(emailOutbox.createdAt, new Date(Date.now() - HOUR)),
  );

  // Counts queued rows, so an email still waiting counts too.
  const [sent] = await db.select({ value: count() }).from(emailOutbox).where(recentCodeEmails);
  if ((sent?.value ?? 0) >= SIGNUP.MAX_CODE_EMAILS_PER_HOUR) {
    // The oldest of those emails tells the user how long to wait.
    const [oldest] = await db
      .select({ createdAt: emailOutbox.createdAt })
      .from(emailOutbox)
      .where(recentCodeEmails)
      .orderBy(emailOutbox.createdAt)
      .limit(1);
    const retryAfter = oldest ? Math.max(1, Math.ceil((oldest.createdAt.getTime() + HOUR - Date.now()) / 1000)) : 3600;
    throw createError.tooManyRequests(ERROR_CODES.RATE_LIMITED, MESSAGES.RATE_LIMITED, { extra: { retryAfter } });
  }
}
