import type { RequestHandler, Response } from 'express';
import { ERROR_CODES } from '@repo/contracts/constants/error-codes';
import { MESSAGES } from '@repo/contracts/constants/messages';
import { createError } from '@/shared/middleware/error.middleware';
import { clearSessionCookie } from '@/shared/utils/cookie.utils';

/**
 * Put this in front of any route that needs a signed-in user:
 *     router.get('/', requireAuth, getProfileController)
 * Not signed in → 401 UNAUTHORIZED (and the sid cookie is cleared, just in case).
 */
export const requireAuth: RequestHandler = (_req, res, next) => {
  if (!res.locals.session || !res.locals.user) {
    throw createError.unauthorized(ERROR_CODES.UNAUTHORIZED, MESSAGES.UNAUTHORIZED, {
      clearCookies: [clearSessionCookie],
    });
  }
  next();
};

/**
 * Inside a route protected by requireAuth, this returns the session and user WITH proper types
 * (TypeScript can't know that requireAuth already checked they exist).
 */
export function getAuth(res: Response) {
  const { session, user } = res.locals;
  if (!session || !user) {
    throw createError.unauthorized(ERROR_CODES.UNAUTHORIZED, MESSAGES.UNAUTHORIZED);
  }
  return { session, user };
}
