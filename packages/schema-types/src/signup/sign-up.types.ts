import { z } from 'zod';
import { EmailSchema, NewPasswordSchema } from '../shared/fields.schema';
import { BioSchema, UsernameSchema } from '../shared/profile-fields.schema';

/**
 * POST /api/auth/signup   body: { email, password, username, bio? }
 * The profile is typed here, at sign-up, and created together with the account at verify.
 * z.strictObject = any extra key (like "role": "admin") is an error, not silently ignored.
 */
export const SignUpPayloadValidationSchema = z.strictObject({
  email: EmailSchema,
  password: NewPasswordSchema,
  username: UsernameSchema,
  bio: BioSchema.optional(),
});
export type SignUpPayloadValidationSchemaType = z.infer<typeof SignUpPayloadValidationSchema>;

/** 201 Created: the pending sign-up exists; now check your email for the code. */
export type SignUpResponseType = { message: string; next: 'verify-email' };
