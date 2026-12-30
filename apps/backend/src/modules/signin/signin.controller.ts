import type { RequestHandler } from 'express';
import type { SessionInfoResponse } from '@repo/contracts/signin/session-info.types';
import { getSessionUser } from '@/modules/signin/signin.service';
import { getAuth } from '@/modules/signin/authentication.middleware';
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
