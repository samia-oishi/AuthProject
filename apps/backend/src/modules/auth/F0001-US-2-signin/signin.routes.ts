import { Router } from 'express';
import { sessionInfoController } from './controllers/session-info.controller';
import { requireAuth } from '@/middleware/authentication.middleware';
import { noStore } from '@/middleware/no-store.middleware';

/**
 * SIGN IN AND OUT: the addresses, and the checks in front of each one.
 * signin.routes.ts → controllers/ → services/ → database
 */

const router = Router();
router.use(noStore);

router.get('/session', requireAuth, sessionInfoController); // step 4 · a guest gets 401

export default router;
