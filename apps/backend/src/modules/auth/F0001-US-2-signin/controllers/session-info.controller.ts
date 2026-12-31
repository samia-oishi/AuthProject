import type { RequestHandler } from 'express';
import type { SessionInfoResponseType } from '@repo/schema-types/signin/session-info.types';
import { getAuth } from '@/middleware/authentication.middleware';
import { makeCsrfToken } from '@/utils/security.utils';
import { sessionInfoService } from '../services/session-info.service';

/** GET /api/auth/session → 200 { user, csrfToken } */
export const sessionInfoController: RequestHandler = async (_req, res) => {
  // requireAuth already ran (see signin.routes.ts), so there is a signed-in user here.
  const { session, user } = getAuth(res);
  const body: SessionInfoResponseType = {
    user: await sessionInfoService(user),
    csrfToken: makeCsrfToken(session.csrfSecret), // made from this session's secret
  };
  res.json(body);
};
