import { ERROR_CODES } from '@repo/contracts/constants/error-codes';
import { MESSAGES } from '@repo/contracts/constants/messages';
import type { Profile } from '@repo/contracts/shared/profile-fields.schema';
import type { UpdateProfileBody } from '@repo/contracts/profile/update-profile.types';
import { createError } from '@/shared/middleware/error.middleware';
import { findProfile, toProfile, updateProfile } from '@/modules/profile/profile.queries';
import { isUniqueViolation } from '@/shared/utils/db-errors.utils';

/**
 * PROFILE, file 3 of 4: the rules. READ and EDIT the profile.
 * (It is created at sign-up, by verifyEmail() in signup.service.ts.)
 * The user id ALWAYS comes from the session (res.locals), never from the body or URL,
 * so nobody can read or change someone else's profile.
 */

/** Every account has a profile, so a missing one is a bug on our side → 500. */
function missingProfile(): never {
  throw new Error('This user has no profile row');
}

export async function getProfile(userId: string): Promise<Profile> {
  const row = await findProfile(userId);
  if (!row) missingProfile();
  return toProfile(row);
}

/**
 * "Is this username taken?" is decided by the UNIQUE constraint, not by checking first:
 * a check-then-update has a gap where two people could both pass the check.
 */
export async function editProfile(userId: string, body: UpdateProfileBody): Promise<Profile> {
  try {
    const row = await updateProfile(userId, body); // only the fields sent; the others stay the same
    if (!row) missingProfile();
    return toProfile(row);
  } catch (error) {
    if (isUniqueViolation(error, 'profiles_username_unique')) {
      throw createError.conflict(ERROR_CODES.USERNAME_TAKEN, MESSAGES.USERNAME_TAKEN, {
        fields: { username: MESSAGES.USERNAME_TAKEN },
      });
    }
    throw error;
  }
}
