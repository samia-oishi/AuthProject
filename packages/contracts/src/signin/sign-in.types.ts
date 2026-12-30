import { z } from 'zod';
import { EmailSchema, ExistingPasswordSchema } from '../shared/fields.schema';
import type { SessionUser } from './session-info.types';

/** POST /api/auth/signin   body: { email, password, returnTo? } */
export const SignInBodySchema = z.strictObject({
  email: EmailSchema,
  password: ExistingPasswordSchema,
  returnTo: z.string().max(2048).optional(),
});
export type SignInBody = z.infer<typeof SignInBodySchema>;

export type SignInResponse = {
  user: SessionUser;
  /** The NEW CSRF token: the old one stopped working because the session rotated. */
  csrfToken: string;
  /** Where the frontend should go next. Always a safe path on our own site. */
  redirect: string;
};
