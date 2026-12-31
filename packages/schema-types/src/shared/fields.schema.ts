import { z } from 'zod';
import { PASSWORD } from '../constants/variables';

/**
 * Field rules used by several endpoints.
 *
 * Email: trim spaces, lowercase, then check it looks like an email.
 * ("  Alice@Example.com " becomes "alice@example.com".)
 */
export const EmailSchema = z
  .string({ error: 'Enter your email address.' })
  .trim()
  .toLowerCase()
  .max(254, 'That email address is too long.')
  .pipe(z.email('Enter a valid email address.'));

/**
 * A NEW password (sign up, reset, change). Board: 8–128 characters and NOT trimmed —
 * a space at the end is part of the password. The max stops someone sending a 10 MB
 * "password" to make argon2 work very hard.
 */
export const NewPasswordSchema = z
  .string({ error: 'Enter a password.' })
  .min(PASSWORD.MIN_LENGTH, `Use at least ${PASSWORD.MIN_LENGTH} characters.`)
  .max(PASSWORD.MAX_LENGTH, `Use at most ${PASSWORD.MAX_LENGTH} characters.`);

/**
 * An EXISTING password (sign in, "current password", delete account). Only "not empty" and
 * "not huge": never tell someone *why* the password they typed is wrong.
 */
export const ExistingPasswordSchema = z
  .string({ error: 'Enter your password.' })
  .min(1, 'Enter your password.')
  .max(PASSWORD.MAX_LENGTH, 'Invalid email or password.');

/** A 6-digit code, exactly. "12345" or "12a456" fail. */
export const OtpCodeSchema = z
  .string({ error: 'Enter the 6-digit code.' })
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code.');
