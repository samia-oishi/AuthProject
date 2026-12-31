import { z } from 'zod';
import { OtpCodeSchema } from '../shared/fields.schema';

/**
 * POST /api/auth/verify-email   body: { code }
 * The email is NOT sent: the server finds the sign-up through the signup_token cookie.
 */
export const VerifyEmailPayloadValidationSchema = z.strictObject({ code: OtpCodeSchema });
export type VerifyEmailPayloadValidationSchemaType = z.infer<typeof VerifyEmailPayloadValidationSchema>;

export type VerifyEmailResponseType = { message: string; redirect: '/signin' };
