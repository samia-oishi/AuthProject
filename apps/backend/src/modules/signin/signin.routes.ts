import { Router } from 'express';
import { sessionInfoController } from '@/modules/signin/signin.controller';
import { requireAuth } from '@/modules/signin/authentication.middleware';
import { noStore } from '@/shared/middleware/no-store.middleware';

/**
 * SIGN IN AND OUT, file 1 of 4: the addresses, and the checks in front of each one.
 * signin.routes.ts → signin.controller.ts → signin.service.ts → signin.queries.ts
 */

const router = Router();
router.use(noStore);

router.get('/session', requireAuth, sessionInfoController); // step 4 · a guest gets 401

export default router;
