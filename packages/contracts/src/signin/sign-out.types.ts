import { z } from 'zod';

/**
 * POST /api/auth/signout   body: {}
 * Sign out has no options: it ends only THIS browser's session. Your other browsers stay signed in.
 * The body must be empty; any key (for example `scope`) → 400 BAD_REQUEST.
 */
export const SignOutBodySchema = z.strictObject({});
export type SignOutBody = z.infer<typeof SignOutBodySchema>;

export type SignOutResponse = { message: string };
