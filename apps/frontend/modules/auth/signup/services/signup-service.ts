import type { SignUpPayloadValidationSchemaType } from '@repo/schema-types/signup/sign-up.types';
import type { VerifyEmailPayloadValidationSchemaType } from '@repo/schema-types/signup/verify-email.types';
import * as signupApi from '../api/signup-api';

/**
 * SERVICE: sits between the handlers and hooks above it and the api/ calls below it.
 * Plain functions: no React, no pop-up messages, no fetch().
 */
export function signUp(payload: SignUpPayloadValidationSchemaType) {
  return signupApi.signUp(payload);
}

export function verifyEmail(payload: VerifyEmailPayloadValidationSchemaType) {
  return signupApi.verifyEmail(payload);
}
