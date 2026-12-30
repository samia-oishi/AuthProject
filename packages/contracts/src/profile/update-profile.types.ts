import { z } from 'zod';
import { BioSchema, UsernameSchema, type Profile } from '../shared/profile-fields.schema';

/** PATCH /api/profile   body: any of { username, bio } — at least one. → 200 { profile } */
export const UpdateProfileBodySchema = z
  .strictObject({
    username: UsernameSchema.optional(),
    bio: BioSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'Change at least one field.');
export type UpdateProfileBody = z.infer<typeof UpdateProfileBodySchema>;
export type UpdateProfileResponse = { profile: Profile };
