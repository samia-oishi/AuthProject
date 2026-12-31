import type { CookieOptions, Response } from 'express';
import { env } from '@/config/env';
import { COOKIE_NAMES, SIGNUP } from '@repo/schema-types/constants/variables';

/**
 * Board: "Cookie clearing only works if name, Path, Domain and flags match the cookie that was set."
 * So every cookie has ONE options object, used both when setting and when clearing it.
 *
 * What the options mean:
 *   httpOnly: true   → JavaScript in the page can't read it (an XSS bug can't steal it)
 *   secure           → only sent over HTTPS (browsers make an exception for http://localhost)
 *   sameSite: 'lax'  → not sent with POSTs coming from other websites
 *   path             → the URL paths the browser sends it to
 *   maxAge           → how long it lives; without it, it's deleted when the browser closes
 */
const SESSION_COOKIE: CookieOptions = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax', path: '/' };
// The sign-up cookie is only needed by /api/auth/... endpoints, so it's only sent there.
const SIGNUP_COOKIE: CookieOptions = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax', path: '/api/auth' };

/** Board ④: no Max-Age, so the cookie dies with the browser. The server ends the session after 12 h anyway. */
export function setSessionCookie(res: Response, rawSessionId: string) {
  res.cookie(COOKIE_NAMES.SESSION, rawSessionId, SESSION_COOKIE);
}
export function clearSessionCookie(res: Response) {
  res.clearCookie(COOKIE_NAMES.SESSION, SESSION_COOKIE);
}

export function setSignupTokenCookie(res: Response, rawToken: string) {
  res.cookie(COOKIE_NAMES.SIGNUP_TOKEN, rawToken, { ...SIGNUP_COOKIE, maxAge: SIGNUP.PENDING_TTL_MS });
}
export function clearSignupTokenCookie(res: Response) {
  res.clearCookie(COOKIE_NAMES.SIGNUP_TOKEN, SIGNUP_COOKIE);
}
