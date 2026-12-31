import type { SignUpPayloadValidationSchemaType } from '@repo/schema-types/signup/sign-up.types';
import type { VerifyEmailPayloadValidationSchemaType } from '@repo/schema-types/signup/verify-email.types';
import * as signupService from '../services/signup-service';

/**
 * HANDLERS: what the components call to CHANGE something.
 * No pop-up messages here: the form and the code window show every error themselves.
 */
export const handleSignUp = (payload: SignUpPayloadValidationSchemaType) => signupService.signUp(payload);

export const handleVerifyEmail = (payload: VerifyEmailPayloadValidationSchemaType) => signupService.verifyEmail(payload);
