import { apiRequest } from '@/shared/api/fetch-with-cookies';
import type { SignUpPayloadValidationSchemaType, SignUpResponseType } from '@repo/schema-types/signup/sign-up.types';
import type { VerifyEmailPayloadValidationSchemaType, VerifyEmailResponseType } from '@repo/schema-types/signup/verify-email.types';
import { SIGNUP_ENDPOINTS } from './api-constants';

/** POST /api/auth/signup → 201, sets the signup_token cookie and emails a code. */
export function signUp(body: SignUpPayloadValidationSchemaType) {
  return apiRequest<SignUpResponseType>('POST', SIGNUP_ENDPOINTS.SIGN_UP, body);
}

/** POST /api/auth/verify-email → 200, the account and profile now exist (you still have to sign in). */
export function verifyEmail(body: VerifyEmailPayloadValidationSchemaType) {
  return apiRequest<VerifyEmailResponseType>('POST', SIGNUP_ENDPOINTS.VERIFY_EMAIL, body);
}
