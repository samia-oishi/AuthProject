import type { RequestHandler } from 'express';
import { MESSAGES } from '@repo/schema-types/constants/messages';
import { COOKIE_NAMES } from '@repo/schema-types/constants/variables';
import type { SignUpPayloadValidationSchemaType, SignUpResponseType } from '@repo/schema-types/signup/sign-up.types';
import { setSignupTokenCookie } from '@/utils/cookie.utils';
import { getCookie } from '@/utils/request.utils';
import { signUpService } from '../services/sign-up.service';

/**
 * A controller only does request in, response out:
 * it reads the request, calls the service (the rules), and sends the answer.
 */

/** POST /api/auth/signup → 201 + signup_token cookie */
export const signUpController: RequestHandler = async (req, res) => {
  const body = res.locals.validated as SignUpPayloadValidationSchemaType; // checked by validate(SignUpPayloadValidationSchema)

  const { rawSignupToken } = await signUpService({
    ...body,
    existingSignupToken: getCookie(req, COOKIE_NAMES.SIGNUP_TOKEN),
  });

  setSignupTokenCookie(res, rawSignupToken);
  const reply: SignUpResponseType = { message: MESSAGES.SIGNUP_ACCEPTED, next: 'verify-email' };
  res.status(201).json(reply);
};
