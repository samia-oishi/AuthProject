import { Router } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { SignInBodySchema, type SignInBody } from '@repo/contracts/signin/sign-in.types';
import { SignOutBodySchema } from '@repo/contracts/signin/sign-out.types';
import { sessionInfoController, signInController, signOutController } from '@/modules/signin/signin.controller';
import { requireAuth } from '@/modules/signin/authentication.middleware';
import { noStore } from '@/shared/middleware/no-store.middleware';
import { createLimiter } from '@/shared/middleware/rate-limit.middleware';
import { validate } from '@/shared/middleware/validation.middleware';

/**
 * SIGN IN AND OUT, file 1 of 4: the addresses, and the checks in front of each one.
 * signin.routes.ts → signin.controller.ts → signin.service.ts → signin.queries.ts
 */

const MINUTE = 60_000;

const signinIpLimiter = createLimiter({ name: 'signin-ip', windowMs: 15 * MINUTE, limit: 20 });
// Runs AFTER validate, so the email is already lowercased: "Alice@x.com" and "alice@x.com" share a counter.
const signinEmailLimiter = createLimiter({
  name: 'signin-ip-email',
  windowMs: 15 * MINUTE,
  limit: 10,
  key: (req, res) => `${ipKeyGenerator(req.ip ?? 'unknown')}:${(res.locals.validated as SignInBody).email}`,
});

const router = Router();
router.use(noStore);

router.get('/session', requireAuth, sessionInfoController); // step 4 · a guest gets 401
router.post('/signin', signinIpLimiter, validate(SignInBodySchema), signinEmailLimiter, signInController); // step 7
// POST only. There is deliberately NO GET /signout (board: "A GET logout lets any page sign users out with an image tag").
router.post('/signout', validate(SignOutBodySchema), signOutController); // step 8

export default router;
