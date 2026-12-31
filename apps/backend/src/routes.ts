import { Router } from 'express';
import signinRoutes from '@/modules/auth/F0001-US-2-signin/signin.routes';

/**
 * Every feature's router. app.ts puts this one at /api, and each address is made of three parts:
 *   '/api' in app.ts + '/auth' here + router.get('/session') in the feature = GET /api/auth/session
 */
export const apiRouter = Router();

apiRouter.use('/auth', signinRoutes); // GET /session
