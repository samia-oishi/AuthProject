/** data-testid values for F0001-US-1 (sign up). The tests import these. */
export const SIGNUP_IDS = {
  FORM: 'signup-form',
  EMAIL: 'signup-email',
  PASSWORD: 'signup-password',
  CONFIRM_PASSWORD: 'signup-confirm-password',
  USERNAME: 'signup-username',
  BIO: 'signup-bio',
  SUBMIT: 'signup-submit',
  FORM_ERROR: 'signup-form-error',
  SIGN_IN_INSTEAD: 'signup-sign-in-instead',
  COOKIES_BLOCKED: 'signup-cookies-blocked',
  CONTINUE_VERIFYING: 'signup-continue-verifying',
} as const;

export const OTP_IDS = {
  DIALOG: 'otp-dialog',
  SENT_TO: 'otp-sent-to',
  CODE: 'otp-code',
  ERROR: 'otp-error',
  WRONG_EMAIL: 'otp-wrong-email',
  LEAVE_CONFIRM: 'otp-leave-confirm',
  LEAVE_YES: 'otp-leave-yes',
  LEAVE_NO: 'otp-leave-no',
} as const;
