import { Router, type Request } from 'express';
import { COOKIE_NAMES } from '@repo/schema-types/constants/variables';
import { SignUpPayloadValidationSchema } from '@repo/schema-types/signup/sign-up.types';
import { VerifyEmailPayloadValidationSchema } from '@repo/schema-types/signup/verify-email.types';
import { signUpController } from './controllers/sign-up.controller';
import { verifyEmailController } from './controllers/verify-email.controller';
import { noStore } from '@/middleware/no-store.middleware';
import { createLimiter } from '@/middleware/rate-limit.middleware';
import { validate } from '@/middleware/validation.middleware';
import { getCookie } from '@/utils/request.utils';
import { sha256 } from '@/utils/security.utils';

/**
 * SIGN UP: the addresses, and the checks in front of each one.
 * signup.routes.ts → controllers/ → services/ → database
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

router.post('/signup', signupIpLimiter, validate(SignUpPayloadValidationSchema), signUpController);
router.post('/verify-email', verifyIpLimiter, verifyTokenLimiter, validate(VerifyEmailPayloadValidationSchema), verifyEmailController);

export default router;
