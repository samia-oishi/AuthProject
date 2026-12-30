import { Router } from 'express';
import { UpdateProfileBodySchema } from '@repo/contracts/profile/update-profile.types';
import { getProfileController, updateProfileController } from '@/modules/profile/profile.controller';
import { requireAuth } from '@/modules/signin/authentication.middleware';
import { noStore } from '@/shared/middleware/no-store.middleware';
import { createLimiter } from '@/shared/middleware/rate-limit.middleware';
import { validate } from '@/shared/middleware/validation.middleware';

/**
 * PROFILE, file 1 of 4: the addresses, and the checks in front of each one.
 * profile.routes.ts → profile.controller.ts → profile.service.ts → profile.queries.ts
 */

// Board: at most 30 profile edits per 15 minutes per user.
const profileWriteLimiter = createLimiter({
  name: 'profile-write-user',
  windowMs: 15 * 60_000,
  limit: 30,
  key: (_req, res) => res.locals.user?.id,
});

const router = Router();
// Every profile route: no caching, and you must be signed in.
router.use(noStore, requireAuth);

router.get('/', getProfileController);
router.patch('/', profileWriteLimiter, validate(UpdateProfileBodySchema), updateProfileController);

export default router;
