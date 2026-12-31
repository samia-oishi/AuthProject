import { z } from 'zod';
import { OtpCodeSchema } from '../shared/fields.schema';

/**
 * POST /api/auth/verify-email   body: { code }
 * The email is NOT sent: the server finds the sign-up through the signup_token cookie.
 */
export const VerifyEmailBodySchema = z.strictObject({ code: OtpCodeSchema });
export type VerifyEmailBody = z.infer<typeof VerifyEmailBodySchema>;

export type VerifyEmailResponse = { message: string; redirect: '/signin' };
