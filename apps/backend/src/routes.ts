import { Router } from 'express';
import signupRoutes from '@/modules/auth/F0001-US-1-signup/signup.routes';
import signinRoutes from '@/modules/auth/F0001-US-2-signin/signin.routes';

/**
 * Every feature's router. app.ts puts this one at /api, and each address is made of three parts:
 *   '/api' in app.ts + '/auth' here + router.post('/signup') in the feature = POST /api/auth/signup
 */
export const apiRouter = Router();

apiRouter.use('/auth', signinRoutes); // GET /session
apiRouter.use('/auth', signupRoutes); // POST /signup · POST /verify-email
