import { apiRequest } from '@/shared/api-client';
import type { GetProfileResponse } from '@repo/contracts/profile/get-profile.types';
import type { UpdateProfileBody, UpdateProfileResponse } from '@repo/contracts/profile/update-profile.types';

/** GET /api/profile → { profile }. Every account has one: it was made at sign-up. */
export function getProfile() {
  return apiRequest<GetProfileResponse>('GET', '/profile');
}

/** PATCH /api/profile → 200 { profile }. Send only the fields that changed. */
export function updateProfile(body: UpdateProfileBody) {
  return apiRequest<UpdateProfileResponse>('PATCH', '/profile', body);
}
