import type { RequestHandler } from 'express';
import { env } from '@/shared/env';
import { ERROR_CODES } from '@repo/contracts/constants/error-codes';
import { MESSAGES } from '@repo/contracts/constants/messages';
import { CSRF_HEADER_NAME } from '@repo/contracts/constants/variables';
import { createError } from '@/shared/middleware/error.middleware';
import { isValidCsrfToken } from '@/shared/utils/security.utils';

/** Reading never changes anything, so these methods don't need a CSRF check. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * THE PROBLEM (CSRF = Cross-Site Request Forgery)
 * Your browser sends our cookies with EVERY request to our site — even one started by another
 * website. So evil.com could contain a hidden form that POSTs to /api/profile, and the
 * browser would attach your session cookie.
 *
 * THE FIX: two locks
 * 1. The Origin check, for EVERY request that changes something (POST, PATCH, DELETE…).
 *    Browsers put the site a request came from in the Origin header, and a web page can't fake
 *    it. If it's there and isn't our frontend → 403. (curl sends no Origin: that's fine, because
 *    CSRF needs a victim's browser.) For guests (sign up, verify email, sign in) this is the lock.
 * 2. The CSRF token, when there is a session. The request must also carry X-CSRF-Token.
 *    Our frontend gets it from GET /api/auth/session or the sign-in reply. Another website
 *    can't read those replies, so it can't know the token, so it can't forge the header.
 *    The token is HMAC(CSRF_HMAC_KEY, sessions.csrf_secret). Every sign-in makes a new secret,
 *    so a token from an earlier session stops working.
 */
export const csrfProtection: RequestHandler = (req, res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();

  // Lock 1: the Origin check.
  const origin = req.get('origin');
  if (origin && origin !== env.FRONTEND_ORIGIN) {
    throw createError.forbidden(ERROR_CODES.FORBIDDEN, MESSAGES.FORBIDDEN, { logDetails: `bad origin ${origin}` });
  }

  // A guest has no session, so no token to check: the Origin check above is enough.
  const session = res.locals.session;
  if (!session) return next();

  // Lock 2: the token must match this session's secret.
  const token = req.get(CSRF_HEADER_NAME);
  if (!token || !isValidCsrfToken(session.csrfSecret, token)) {
    throw createError.forbidden(ERROR_CODES.FORBIDDEN, MESSAGES.FORBIDDEN, {
      logDetails: 'missing or wrong x-csrf-token',
    });
  }
  next();
};
