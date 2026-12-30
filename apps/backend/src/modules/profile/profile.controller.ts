import type { RequestHandler } from 'express';
import type { GetProfileResponse } from '@repo/contracts/profile/get-profile.types';
import type { UpdateProfileBody, UpdateProfileResponse } from '@repo/contracts/profile/update-profile.types';
import { editProfile, getProfile } from '@/modules/profile/profile.service';
import { getAuth } from '@/modules/signin/authentication.middleware';

/**
 * PROFILE, file 2 of 4: request in, response out.
 * It reads the request, calls the service (the rules), and sends the answer.
 */

/** GET /api/profile → 200 { profile } */
export const getProfileController: RequestHandler = async (_req, res) => {
  const { user } = getAuth(res);
  const reply: GetProfileResponse = { profile: await getProfile(user.id) };
  res.json(reply);
};

/** PATCH /api/profile → 200 { profile } */
export const updateProfileController: RequestHandler = async (_req, res) => {
  const { user } = getAuth(res);
  const body = res.locals.validated as UpdateProfileBody;
  const reply: UpdateProfileResponse = { profile: await editProfile(user.id, body) };
  res.json(reply);
};
