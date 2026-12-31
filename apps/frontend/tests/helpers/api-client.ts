import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import { profileFields, STRONG_PASSWORD } from './test-data';
import { waitForCode } from './mailpit';

/**
 * Small helpers for API tests. Each Playwright `request` context has its own cookie jar, so it
 * behaves like one browser. Make a second "device" with:  await playwright.request.newContext({ baseURL })
 */

/** GET /api/auth/session → this context's CSRF token, or null for a guest (401; a guest needs none). */
export async function getCsrf(request: APIRequestContext): Promise<string | null> {
  const response = await request.get('/api/auth/session');
  return ((await response.json()) as { csrfToken?: string }).csrfToken ?? null;
}

type Body = Record<string, unknown>;

/**
 * A POST/PATCH/DELETE like our frontend sends it: with this context's CSRF token when it is signed
 * in, without one for a guest. Pass `csrf` to use a specific token, or null to send none.
 */
export async function send(
  request: APIRequestContext,
  method: 'POST' | 'PATCH' | 'DELETE',
  path: string,
  data: Body = {},
  csrf?: string | null,
): Promise<APIResponse> {
  const token = csrf === undefined ? await getCsrf(request) : csrf;
  return request.fetch(path, { method, data, headers: token ? { 'x-csrf-token': token } : {} });
}

type Csrf = string | null;
export const post = (r: APIRequestContext, path: string, data?: Body, csrf?: Csrf) => send(r, 'POST', path, data, csrf);
export const patch = (r: APIRequestContext, path: string, data?: Body, csrf?: Csrf) => send(r, 'PATCH', path, data, csrf);
export const del = (r: APIRequestContext, path: string, data?: Body, csrf?: Csrf) => send(r, 'DELETE', path, data, csrf);

/** The `error` part of a failed reply. */
export async function errorOf(response: APIResponse) {
  return ((await response.json()) as { error: { code: string; message: string; fields?: Record<string, string>; attemptsLeft?: number; retryAfter?: number } }).error;
}

/**
 * Signs up and verifies in this context. Returns when the account (and its profile) exists.
 * `profile` replaces the default username / bio.
 */
export async function signUpAndVerify(
  request: APIRequestContext,
  email: string,
  password = STRONG_PASSWORD,
  profile: Body = profileFields(),
): Promise<void> {
  const since = new Date();
  const signup = await post(request, '/api/auth/signup', { email, password, ...profile });
  expect(signup.status(), await signup.text()).toBe(201);
  const code = await waitForCode(email, { since });
  const verify = await post(request, '/api/auth/verify-email', { code });
  expect(verify.status(), await verify.text()).toBe(200);
}

/** Signs in this context. Returns the reply body (with the new csrfToken). */
export async function signIn(request: APIRequestContext, email: string, password = STRONG_PASSWORD, extra: Body = {}) {
  const response = await post(request, '/api/auth/signin', { email, password, ...extra });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as { user: { id: string; email: string }; csrfToken: string; redirect: string };
}

/** Is this context signed in right now? (A guest gets 401 from the session endpoint.) */
export async function isSignedIn(request: APIRequestContext): Promise<boolean> {
  const response = await request.get('/api/auth/session');
  return response.status() === 200;
}

/** The raw Set-Cookie line for `name` in a response, e.g. "sid=…; Path=/; HttpOnly; Secure; SameSite=Lax". */
export function setCookie(response: APIResponse, name: string): string | undefined {
  return response
    .headersArray()
    .filter((h) => h.name.toLowerCase() === 'set-cookie')
    .map((h) => h.value)
    .find((value) => value.startsWith(`${name}=`));
}
