import type { RequestHandler } from 'express';
import { MESSAGES } from '@repo/contracts/constants/messages';
import { COOKIE_NAMES } from '@repo/contracts/constants/variables';
import type { SignupBody, SignupResponse } from '@repo/contracts/signup/signup.types';
import type { VerifyEmailBody, VerifyEmailResponse } from '@repo/contracts/signup/verify-email.types';
import { signup, verifyEmail } from '@/modules/signup/signup.service';
import { clearSignupTokenCookie, setSignupTokenCookie } from '@/shared/utils/cookie.utils';
import { getCookie } from '@/shared/utils/request.utils';

/**
 * SIGN UP, file 2 of 4: request in, response out.
 * It reads the request, calls the service (the rules), and sends the answer.
 */

/** POST /api/auth/signup → 201 + signup_token cookie */
export const signupController: RequestHandler = async (req, res) => {
  const body = res.locals.validated as SignupBody; // checked by validate(SignupBodySchema)

  const { rawSignupToken } = await signup({
    ...body,
    existingSignupToken: getCookie(req, COOKIE_NAMES.SIGNUP_TOKEN),
  });

  setSignupTokenCookie(res, rawSignupToken);
  const reply: SignupResponse = { message: MESSAGES.SIGNUP_ACCEPTED, next: 'verify-email' };
  res.status(201).json(reply);
};

/** POST /api/auth/verify-email → 200, account created, cookie cleared */
export const verifyEmailController: RequestHandler = async (req, res) => {
  const { code } = res.locals.validated as VerifyEmailBody;

  await verifyEmail({ code, signupToken: getCookie(req, COOKIE_NAMES.SIGNUP_TOKEN) });

  clearSignupTokenCookie(res);
  const reply: VerifyEmailResponse = { message: MESSAGES.EMAIL_VERIFIED, redirect: '/signin' };
  res.json(reply);
};
