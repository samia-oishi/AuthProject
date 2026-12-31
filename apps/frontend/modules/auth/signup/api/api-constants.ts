/** The addresses this module calls. apiRequest adds the /api in front. */
export const SIGNUP_ENDPOINTS = {
  SIGN_UP: '/auth/signup',
  VERIFY_EMAIL: '/auth/verify-email',
} as const;
