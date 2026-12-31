/**
 * GET /api/auth/session — "who am I?", plus my CSRF token. Needs sign-in.
 * The frontend calls this when the page loads. A guest gets 401 UNAUTHORIZED, which the frontend
 * reads as "not signed in".
 */
export type SessionUser = {
  id: string;
  email: string;
  /** From the profile, which every account has (it is created at sign-up). */
  username: string;
};

export type SessionInfoResponseType = { user: SessionUser; csrfToken: string };
