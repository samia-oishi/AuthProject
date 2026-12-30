import type { Profile } from '../shared/profile-fields.schema';

/** GET /api/profile → 200 { profile }. Every account has one: it is created at sign-up. */
export type GetProfileResponse = { profile: Profile };
