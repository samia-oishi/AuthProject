/**
 * All the numbers and names from the Whimsical board, in one place.
 * Times are in milliseconds (ms) because JavaScript's Date works in ms.
 */
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The names of our cookies. */
export const COOKIE_NAMES = {
  SESSION: 'sid', // "you are signed in" — holds the random session ID
  SIGNUP_TOKEN: 'signup_token', // links this browser to its pending sign-up
  RESET_TOKEN: 'reset_token', // links this browser to its password reset
  CSRF_ANON: 'csrf_anon', // CSRF secret for visitors who are not signed in
} as const;

/** The header the frontend must send the CSRF token in. (Express reads headers in lowercase.) */
export const CSRF_HEADER_NAME = 'x-csrf-token';

export const SESSION = {
  DEFAULT_TTL_MS: 12 * HOUR, // board: session lives 12 h…
  REMEMBER_ME_TTL_MS: 30 * DAY, // …or 30 days with "remember me"
  IDLE_TIMEOUT_MS: 1 * HOUR, // signed out after 1 h of doing nothing…
  REMEMBER_ME_IDLE_TIMEOUT_MS: 7 * DAY, // …or 7 days with "remember me"
  TOUCH_INTERVAL_MS: 1 * MINUTE, // board: update last_seen_at at most once a minute
  MAX_PER_USER: 10, // board: 10 sessions max → the oldest is deleted
} as const;

export const SIGNUP = {
  PENDING_TTL_MS: 30 * MINUTE, // board: a pending sign-up lives 30 min
  OTP_TTL_MS: 10 * MINUTE, // board: a code lives 10 min
  MAX_WRONG_CODES: 5, // board: 5 wrong codes → start again
  RESEND_COOLDOWN_MS: 60 * SECOND, // board: wait 60 s between "resend code"
  MAX_CODE_EMAILS_PER_HOUR: 3, // board: max 3 code emails per hour per email
} as const;

export const PASSWORD_RESET = {
  PENDING_TTL_MS: 30 * MINUTE, // the whole reset must be finished within 30 min
  OTP_TTL_MS: 10 * MINUTE,
  MAX_WRONG_CODES: 5,
  RESEND_COOLDOWN_MS: 60 * SECOND,
  MAX_SENDS: 3, // a single reset can send at most 3 codes (first one + 2 resends)
} as const;

export const PASSWORD = {
  MIN_LENGTH: 12,
  MAX_LENGTH: 128,
} as const;

export const LOCKOUT = {
  THRESHOLD: 5, // 5 wrong passwords in a row → locked
  BASE_LOCK_MS: 1 * MINUTE, // first lock 1 min, then 2, 4, 8 … ("short and growing")
  MAX_LOCK_MS: 60 * MINUTE, // never longer than 1 hour
} as const;

export const OUTBOX = {
  BATCH_SIZE: 10, // emails taken per round
  POLL_INTERVAL_MS: 2 * SECOND, // how often the worker looks for new emails
  MAX_ATTEMPTS: 5, // give up after 5 failed sends
  BASE_RETRY_MS: 30 * SECOND, // wait 30 s, 1 min, 2 min, 4 min between tries
  STUCK_AFTER_MS: 5 * MINUTE, // a "processing" email older than this is retried
} as const;

export const CLEANUP = {
  INTERVAL_MS: 10 * MINUTE, // delete expired rows every 10 minutes
  KEEP_SENT_EMAILS_MS: 7 * DAY,
} as const;
