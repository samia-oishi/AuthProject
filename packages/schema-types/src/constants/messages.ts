/**
 * Every sentence a user can see, in one place.
 * Keeping them here (instead of typing them inside each file) means the same situation
 * always shows the same words — important when two answers must look identical
 * (for example "wrong email" and "wrong password" must be indistinguishable).
 */
export const MESSAGES = {
  // ── general errors ──
  BAD_REQUEST: 'Please fix the highlighted fields.',
  NOT_FOUND: 'Route not found.',
  PAYLOAD_TOO_LARGE: 'The request is too large.',
  INTERNAL_ERROR: 'Something went wrong. Please try again.',
  SERVICE_UNAVAILABLE: 'Something went wrong on our side. Try again in a minute.',
  RATE_LIMITED: 'Too many attempts. Please wait and try again.',
  FORBIDDEN: 'Your request could not be verified. Refresh the page and try again.',
  UNAUTHORIZED: 'Please sign in to continue.',

  // ── password rules ──
  PASSWORD_EQUALS_EMAIL: 'Your password must not be your email address.',

  // ── F0001-US-1 sign up ──
  ACCOUNT_EXISTS: 'An account with this email already exists. Please sign in.',
  SIGNUP_ACCEPTED: 'We sent a 6-digit code to your email.',
  SIGNUP_EXPIRED: 'This sign up has expired. Please start again.',
  WRONG_CODE: 'That code is not right.',
  TOO_MANY_WRONG_CODES: 'Too many wrong codes. Please sign up again.',
  EMAIL_VERIFIED: 'Email verified. Please sign in.',

  // ── F0001-US-2 sign in / sign out ──
  INVALID_CREDENTIALS: 'Invalid email or password.',
  SIGNED_OUT: 'You are signed out.',
  ALREADY_SIGNED_OUT: 'Already signed out.',

  // ── profile (asked at sign-up, changed in F0001-US-3) ──
  USERNAME_TAKEN: 'That username is taken.',
  // At verify: someone else took the username between sign-up and verify.
  USERNAME_TAKEN_AT_VERIFY: 'That username was taken. Please sign up again.',
} as const;
