/**
 * Every sentence a user can see, in one place.
 * Keeping them here (instead of typing them inside each file) means the same situation
 * always shows the same words — important when two answers must look identical
 * (for example "wrong email" and "wrong password" must be indistinguishable).
 */
export const MESSAGES = {
  // ── general errors ──
  VALIDATION_ERROR: 'Please fix the highlighted fields.',
  INVALID_JSON: 'The request body is not valid JSON.',
  NOT_FOUND: 'Route not found.',
  PAYLOAD_TOO_LARGE: 'The request is too large.',
  INTERNAL_ERROR: 'Something went wrong. Please try again.',
  SERVICE_UNAVAILABLE: 'Something went wrong on our side. Try again in a minute.',
  RATE_LIMITED: 'Too many attempts. Please wait and try again.',
  RESEND_TOO_SOON: 'Please wait before asking for another code.',
  CSRF_FAILED: 'Your request could not be verified. Refresh the page and try again.',
  UNAUTHENTICATED: 'Please sign in to continue.',

  // ── password rules ──
  PASSWORD_BREACHED: 'This password has appeared in a data breach. Choose another.',
  PASSWORD_EQUALS_EMAIL: 'Your password must not be your email address.',

  // ── F0001 sign up ──
  ACCOUNT_EXISTS: 'An account with this email already exists. Please sign in.',
  SIGNUP_ACCEPTED: 'We sent a 6-digit code to your email.',
  SIGNUP_EXPIRED: 'This sign up has expired. Please start again.',
  WRONG_CODE: 'That code is not right.',
  TOO_MANY_WRONG_CODES: 'Too many wrong codes. Please sign up again.',
  CODE_RESENT: 'We sent a new code.',
  EMAIL_VERIFIED: 'Email verified. Please sign in.',

  // ── F0002 sign in / sign out ──
  INVALID_CREDENTIALS: 'Invalid email or password.',
  SIGNED_OUT: 'You are signed out.',
  ALREADY_SIGNED_OUT: 'Already signed out.',
  SIGNED_OUT_OTHERS: 'Signed out of your other devices.',

  // ── F0003 forgot / reset password ──
  RESET_REQUESTED: 'If an account exists for that email, we sent a 6-digit code.',
  RESET_CODE_RESENT: 'If an account exists for that email, we sent a new code.',
  RESET_INVALID_CODE: 'The code is wrong or has expired.',
  PASSWORD_RESET: 'Password updated. Please sign in.',

  // ── F0004 change password ──
  WRONG_CURRENT_PASSWORD: 'Your current password is incorrect.',
  LOCKED_SIGNED_OUT: "Too many wrong attempts. You've been signed out.",
  PASSWORD_CHANGED: 'Password changed. Other devices were signed out.',
  SAME_PASSWORD: 'Choose a password you are not using now.',

  // ── F0005 profile / F0006 delete account / F0007 devices ──
  PROFILE_NOT_FOUND: 'You have not created a profile yet.',
  PROFILE_EXISTS: 'You already have a profile.',
  USERNAME_TAKEN: 'That username is taken.',
  ACCOUNT_DELETED: 'Your account has been deleted.',
  SESSION_NOT_FOUND: 'That device session was not found.',
  DEVICE_SIGNED_OUT: 'That device has been signed out.',
} as const;
