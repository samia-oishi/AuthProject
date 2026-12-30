/**
 * The CSRF token, kept in memory (a plain variable, NOT localStorage).
 *
 * Only a signed-in user has one. The backend gives it to us in the body of:
 *   GET  /api/auth/session    (every page load, when signed in)
 *   POST /api/auth/signin     (a NEW token: the old one stops working)
 * and we send it back in the X-CSRF-Token header on every POST, PATCH and DELETE.
 * A guest has none (null): the backend's Origin check protects guest requests.
 * Another website can't read it, so it can't forge our requests.
 */
let csrfToken: string | null = null;

export function getCsrfToken(): string | null {
  return csrfToken;
}

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}
