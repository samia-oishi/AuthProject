import { Router, type Request } from 'express';
import { COOKIE_NAMES } from '@repo/contracts/constants/variables';
import { SignupBodySchema } from '@repo/contracts/signup/signup.types';
import { VerifyEmailBodySchema } from '@repo/contracts/signup/verify-email.types';
import { signupController, verifyEmailController } from '@/modules/signup/signup.controller';
import { noStore } from '@/shared/middleware/no-store.middleware';
import { createLimiter } from '@/shared/middleware/rate-limit.middleware';
import { validate } from '@/shared/middleware/validation.middleware';
import { getCookie } from '@/shared/utils/request.utils';
import { sha256 } from '@/shared/utils/security.utils';

/**
 * SIGN UP, file 1 of 4: the addresses, and the checks in front of each one.
 * signup.routes.ts → signup.controller.ts → signup.service.ts → signup.queries.ts
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Count per sign-up (cookie) instead of per IP. No cookie → fall back to the IP. */
const bySignupToken = (req: Request) => {
  const token = getCookie(req, COOKIE_NAMES.SIGNUP_TOKEN);
  return token ? sha256(token) : undefined;
};

const signupIpLimiter = createLimiter({ name: 'signup-ip', windowMs: HOUR, limit: 10 });
const verifyIpLimiter = createLimiter({ name: 'verify-ip', windowMs: 15 * MINUTE, limit: 30 });
const verifyTokenLimiter = createLimiter({ name: 'verify-token', windowMs: 15 * MINUTE, limit: 10, key: bySignupToken });

/**
 * Each route is a chain, run left to right. Any step can stop the chain by throwing.
 *   noStore → rate limit → validate → controller
 * (CSRF already ran for every request in app.ts.)
 */
const router = Router();
router.use(noStore);

router.post('/signup', signupIpLimiter, validate(SignupBodySchema), signupController);
router.post('/verify-email', verifyIpLimiter, verifyTokenLimiter, validate(VerifyEmailBodySchema), verifyEmailController);

export default router;
