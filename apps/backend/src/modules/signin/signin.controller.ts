import type { RequestHandler } from 'express';
import { MESSAGES } from '@repo/contracts/constants/messages';
import type { SessionInfoResponse } from '@repo/contracts/signin/session-info.types';
import type { SignInBody, SignInResponse } from '@repo/contracts/signin/sign-in.types';
import type { SignOutResponse } from '@repo/contracts/signin/sign-out.types';
import { getSessionUser, signIn, signOut } from '@/modules/signin/signin.service';
import { getAuth } from '@/modules/signin/authentication.middleware';
import { clearSessionCookie, setSessionCookie } from '@/shared/utils/cookie.utils';
import { getClientIp, getUserAgent } from '@/shared/utils/request.utils';
import { safeRedirectPath } from '@/modules/signin/safe-redirect.utils';
import { makeCsrfToken } from '@/shared/utils/security.utils';

/**
 * SIGN IN AND OUT, file 2 of 4: request in, response out.
 * It reads the request, calls the service (the rules), and sends the answer.
 */

/** GET /api/auth/session → 200 { user, csrfToken } */
export const sessionInfoController: RequestHandler = async (_req, res) => {
  // requireAuth already ran (see signin.routes.ts), so there is a signed-in user here.
  const { session, user } = getAuth(res);
  const body: SessionInfoResponse = {
    user: await getSessionUser(user),
    csrfToken: makeCsrfToken(session.csrfSecret), // made from this session's secret
  };
  res.json(body);
};

/** POST /api/auth/signin → 200 + sid cookie */
export const signInController: RequestHandler = async (req, res) => {
  const body = res.locals.validated as SignInBody;

  const result = await signIn({
    ...body,
    oldSessionId: res.locals.session?.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  // ④ The session ID only ever travels in the Set-Cookie header — never in the JSON body.
  setSessionCookie(res, result.rawSessionId);

  const reply: SignInResponse = {
    user: result.user,
    csrfToken: result.csrfToken,
    redirect: safeRedirectPath(body.returnTo),
  };
  res.json(reply);
};

/** POST /api/auth/signout → 200 (always, even if you were not signed in) */
export const signOutController: RequestHandler = async (_req, res) => {
  const session = res.locals.session;

  // ① Not signed in → nothing to do. Still 200: signing out twice is fine ("idempotent").
  if (!session) {
    clearSessionCookie(res);
    const reply: SignOutResponse = { message: MESSAGES.ALREADY_SIGNED_OUT };
    res.json(reply);
    return;
  }

  // ④ Delete first. Only clear the cookie once the delete worked.
  await signOut(session.id);

  // ⑤ This browser is signed out.
  clearSessionCookie(res);
  const reply: SignOutResponse = { message: MESSAGES.SIGNED_OUT };
  res.json(reply);
};
