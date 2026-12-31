/**
 * Every `error.code` the API can send back.
 * The frontend decides what to do by looking at the CODE (never at the message text),
 * so these strings must never change once the frontend uses them.
 * The comment after each one is the HTTP status it goes with.
 */
export const ERROR_CODES = {
  BAD_REQUEST: 'BAD_REQUEST', // 400 a field is wrong (comes with `fields`), or the body isn't valid JSON (no `fields`)
  WRONG_CODE: 'WRONG_CODE', // 400 wrong sign-up code (comes with `attemptsLeft`)
  INVALID_OR_EXPIRED_CODE: 'INVALID_OR_EXPIRED_CODE', // 400 code or sign-up no longer usable
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS', // 401 sign-in failed (always the same answer)
  UNAUTHORIZED: 'UNAUTHORIZED', // 401 you are not signed in (or no longer)
  FORBIDDEN: 'FORBIDDEN', // 403 missing or wrong X-CSRF-Token header, or a foreign Origin
  NOT_FOUND: 'NOT_FOUND', // 404 no such route
  ACCOUNT_EXISTS: 'ACCOUNT_EXISTS', // 409
  USERNAME_TAKEN: 'USERNAME_TAKEN', // 409 (at sign-up, verify or edit)
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE', // 413
  RATE_LIMITED: 'RATE_LIMITED', // 429 (comes with `retryAfter` seconds)
  INTERNAL_ERROR: 'INTERNAL_ERROR', // 500 a bug on our side
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE', // 503 the database is down
} as const;

/** A TypeScript type meaning "one of the strings above". */
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
