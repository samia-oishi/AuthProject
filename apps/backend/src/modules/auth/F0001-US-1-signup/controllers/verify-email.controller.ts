import type { RequestHandler } from 'express';
import { MESSAGES } from '@repo/schema-types/constants/messages';
import { COOKIE_NAMES } from '@repo/schema-types/constants/variables';
import type { VerifyEmailPayloadValidationSchemaType, VerifyEmailResponseType } from '@repo/schema-types/signup/verify-email.types';
import { clearSignupTokenCookie } from '@/utils/cookie.utils';
import { getCookie } from '@/utils/request.utils';
import { verifyEmailService } from '../services/verify-email.service';

/** POST /api/auth/verify-email → 200, account created, cookie cleared */
export const verifyEmailController: RequestHandler = async (req, res) => {
  const { code } = res.locals.validated as VerifyEmailPayloadValidationSchemaType;

  await verifyEmailService({ code, signupToken: getCookie(req, COOKIE_NAMES.SIGNUP_TOKEN) });

  clearSignupTokenCookie(res);
  const reply: VerifyEmailResponseType = { message: MESSAGES.EMAIL_VERIFIED, redirect: '/signin' };
  res.json(reply);
};
