import { apiRequest } from '@/shared/api-client';
import type { SignupBody, SignupResponse } from '@repo/contracts/signup/signup.types';
import type { VerifyEmailBody, VerifyEmailResponse } from '@repo/contracts/signup/verify-email.types';

/** POST /api/auth/signup → 201, sets the signup_token cookie and emails a code. */
export function signUp(body: SignupBody) {
  return apiRequest<SignupResponse>('POST', '/auth/signup', body);
}

/** POST /api/auth/verify-email → 200, the account and profile now exist (you still have to sign in). */
export function verifyEmail(body: VerifyEmailBody) {
  return apiRequest<VerifyEmailResponse>('POST', '/auth/verify-email', body);
}
