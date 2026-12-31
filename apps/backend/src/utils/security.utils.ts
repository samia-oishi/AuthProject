import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '@/config/env';

/**
 * A long random secret: 32 random bytes written as URL-safe text (43 characters).
 * Used for the session ID, signup_token, reset_token and CSRF secrets.
 * randomBytes uses the operating system's secure random generator — never use Math.random() for secrets.
 */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * SHA-256 "fingerprint" of a value, as 64 hex characters.
 * Same input → same output, but you can't go back from the output to the input.
 * We store sha256(token) in the database and compare fingerprints.
 */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Like sha256 but also mixes in a secret key. Without the key, nobody can compute it. */
export function hmac(key: string, value: string): string {
  return createHmac('sha256', key).update(value).digest('hex');
}

/** A 6-digit code like "004213" (leading zeros kept). Every code is equally likely. */
export function generateOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/**
 * How we store a code. Why HMAC and not sha256? There are only 1,000,000 possible codes, so
 * if someone stole the database they could sha256 all of them in a second and find the match.
 * With HMAC they would also need OTP_PEPPER, which lives in .env, not in the database.
 */
export function hashOtp(code: string): string {
  return hmac(env.OTP_PEPPER, code);
}

/**
 * Compares two strings in "constant time". A normal === stops at the first different character,
 * so an attacker could measure how long it takes and guess a secret one character at a time.
 */
export function safeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}

/** CSRF token = HMAC(server key, secret). See csrf.middleware.ts for the full story. */
export function makeCsrfToken(secret: string): string {
  return hmac(env.CSRF_HMAC_KEY, secret);
}

export function isValidCsrfToken(secret: string, token: string): boolean {
  return safeEqual(makeCsrfToken(secret), token);
}
