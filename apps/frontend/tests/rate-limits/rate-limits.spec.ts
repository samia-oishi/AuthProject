import { expect, test, type APIRequestContext, type APIResponse, type PlaywrightWorkerArgs } from '@playwright/test';
import { errorOf, patch, signIn, signUpAndVerify } from '../helpers/api-client';
import { waitForCode } from '../helpers/mailpit';
import { profileFields, STRONG_PASSWORD, uniqueEmail } from '../helpers/test-data';

/**
 * AC-67 — the REAL limits (server on 4101, RATE_LIMIT_MULTIPLIER=1).
 *
 * Express trusts X-Forwarded-For from localhost ('trust proxy' in app.ts, for the Next.js proxy).
 * So each test pretends to come from its own made-up IP: the tests can't use up each other's
 * limits, and you can run them again straight away without restarting the server.
 */
const API = 'http://localhost:4101';

/** A "browser" on its own fake IP, e.g. 10.37.201.4. */
async function fromNewIp(playwright: PlaywrightWorkerArgs['playwright'], headers: Record<string, string> = {}) {
  const ip = `10.${rand()}.${rand()}.${rand()}`;
  return playwright.request.newContext({ baseURL: API, extraHTTPHeaders: { 'x-forwarded-for': ip, ...headers } });
}
const rand = () => Math.floor(Math.random() * 254) + 1;

/** A guest's POST: no CSRF token (guests need none) and no Origin (like curl). */
const postJson = async (request: APIRequestContext, path: string, data: Record<string, unknown>) => request.post(path, { data });

/** The 429 every limit gives: code, Retry-After header and retryAfter in the body agree. */
async function expectRateLimited(response: APIResponse) {
  expect(response.status()).toBe(429);
  const error = await errorOf(response);
  expect(error.code).toBe('RATE_LIMITED');
  expect(error.retryAfter).toBeGreaterThan(0);
  expect(Number(response.headers()['retry-after'])).toBe(error.retryAfter);
}

test('L1 · the 21st sign-in from one IP in 15 minutes → 429', async ({ playwright }) => {
  const browser = await fromNewIp(playwright);
  for (let i = 1; i <= 20; i++) {
    // a different email each time, so only the per-IP limit (20) is in play, not the per-email one (10)
    const response = await postJson(browser, '/api/auth/signin', { email: uniqueEmail('l1'), password: 'wrong password!!' });
    expect(response.status(), `attempt ${i}`).toBe(401);
  }
  await expectRateLimited(await postJson(browser, '/api/auth/signin', { email: uniqueEmail('l1'), password: 'wrong password!!' }));
  await browser.dispose();
});

test('L2 · the 11th sign-in for one email from one IP → 429', async ({ playwright }) => {
  const browser = await fromNewIp(playwright);
  const email = uniqueEmail('l2');
  for (let i = 1; i <= 10; i++) {
    expect((await postJson(browser, '/api/auth/signin', { email, password: 'wrong password!!' })).status()).toBe(401);
  }
  // Upper case on purpose: emails are lowercased BEFORE counting, so this is the same counter.
  await expectRateLimited(await postJson(browser, '/api/auth/signin', { email: email.toUpperCase(), password: 'wrong password!!' }));
  await browser.dispose();
});

test('L4 · the 11th verify-email for one sign-up → 429', async ({ playwright }) => {
  // 1. A real sign-up, to get a signup_token cookie.
  const signup = await fromNewIp(playwright);
  const email = uniqueEmail('l4');
  const since = new Date();
  expect((await postJson(signup, '/api/auth/signup', { email, password: STRONG_PASSWORD, ...profileFields() })).status()).toBe(201);
  await waitForCode(email, { since });
  const { cookies } = await signup.storageState();
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  await signup.dispose();

  // 2. Send that same cookie 11 times. (After 5 wrong codes the sign-up is gone and the server tries
  //    to clear the cookie, so we send it by hand: an attacker would simply keep sending it too.)
  const attacker = await fromNewIp(playwright, { cookie: cookieHeader });
  for (let i = 1; i <= 10; i++) {
    expect((await attacker.post('/api/auth/verify-email', { data: { code: '000000' } })).status(), `attempt ${i}`).toBe(400);
  }
  await expectRateLimited(await attacker.post('/api/auth/verify-email', { data: { code: '000000' } }));
  await attacker.dispose();
});

test('L5 · the 11th sign-up from one IP in 1 hour → 429', async ({ playwright }) => {
  const browser = await fromNewIp(playwright);
  for (let i = 1; i <= 10; i++) {
    // An empty body is refused with 400, but it still counts: the limit is checked before the fields.
    expect((await postJson(browser, '/api/auth/signup', {})).status(), `attempt ${i}`).toBe(400);
  }
  await expectRateLimited(await postJson(browser, '/api/auth/signup', { email: uniqueEmail('l5'), password: STRONG_PASSWORD, ...profileFields() }));
  await browser.dispose();
});

test('L6 · the 31st profile edit by one user in 15 minutes → 429', async ({ playwright }) => {
  const browser = await fromNewIp(playwright);
  const email = uniqueEmail('l6');
  await signUpAndVerify(browser, email);
  const { csrfToken } = await signIn(browser, email);
  for (let i = 1; i <= 30; i++) {
    expect((await patch(browser, '/api/profile', { bio: `Edit ${i}` }, csrfToken)).status(), `edit ${i}`).toBe(200);
  }
  await expectRateLimited(await patch(browser, '/api/profile', { bio: 'One too many' }, csrfToken));
  await browser.dispose();
});
