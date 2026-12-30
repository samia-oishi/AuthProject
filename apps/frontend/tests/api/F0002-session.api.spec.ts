import { expect, test, type APIRequestContext } from '@playwright/test';
import { db } from '../helpers/db';
import { errorOf, getCsrf, isSignedIn, post, setCookie, signIn, signUpAndVerify } from '../helpers/api-client';
import { STRONG_PASSWORD, uniqueEmail, uniqueUsername } from '../helpers/test-data';


/** F0001-US-2 — sign in, session safety and sign out (the API side). */

const API = 'http://localhost:4100';

/** A verified account, created in a throw-away context. */
async function newAccount(
  playwright: { request: { newContext: (o: { baseURL: string }) => Promise<APIRequestContext> } },
  username = uniqueUsername(),
) {
  const email = uniqueEmail();
  const setup = await playwright.request.newContext({ baseURL: API });
  await signUpAndVerify(setup, email, undefined, { username });
  await setup.dispose();
  return email;
}

/** The value of the sid cookie this context holds. */
async function sidOf(request: APIRequestContext) {
  return (await request.storageState()).cookies.find((c) => c.name === 'sid')?.value;
}

// ── sign in ──

test('I1 · AC-25 an unknown email and a wrong password get identical answers', async ({ request, playwright }) => {
  const real = await newAccount(playwright);

  const bodies = [];
  for (const body of [
    { email: uniqueEmail('nobody'), password: STRONG_PASSWORD },
    { email: real, password: 'wrong password!!' },
  ]) {
    const response = await post(request, '/api/auth/signin', body);
    expect(response.status()).toBe(401);
    bodies.push(await response.text());
  }
  expect(new Set(bodies).size).toBe(1);
  expect(JSON.parse(bodies[0]!)).toEqual({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' } });
});

test('I2 · AC-26 an unknown email takes about as long as a wrong password', async ({ request, playwright }) => {
  const real = await newAccount(playwright);
  const time = async (email: string) => {
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const csrf = await getCsrf(request);
      const start = performance.now();
      await post(request, '/api/auth/signin', { email, password: 'wrong password!!' }, csrf);
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b)[2]!; // the median
  };
  const unknown = await time(uniqueEmail('nobody'));
  const known = await time(real);
  expect(Math.max(unknown, known) / Math.min(unknown, known)).toBeLessThan(2);
});

test('I6 · AC-27, AC-68 success: user, new csrfToken, a safe session cookie, 12 hours', async ({ request, playwright }) => {
  const username = uniqueUsername();
  const email = await newAccount(playwright, username);
  const response = await post(request, '/api/auth/signin', { email, password: STRONG_PASSWORD });
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body).toEqual({
    user: { id: expect.any(String), email, username },
    csrfToken: expect.any(String),
    redirect: '/',
  });
  const sid = setCookie(response, 'sid') ?? '';
  for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(sid).toContain(part);
  expect(sid).not.toContain('Max-Age'); // the cookie ends when the browser closes
  expect(JSON.stringify(body)).not.toContain(sid.split(';')[0]!.split('=')[1]!);
  const [session] = await db.sessions(email);
  const hours = (new Date(session!.expires_at).getTime() - Date.now()) / 3_600_000;
  expect(hours).toBeGreaterThan(11.9);
  expect(hours).toBeLessThanOrEqual(12);
});

test('I8 · AC-28 an unsafe returnTo always becomes /', async ({ playwright }) => {
  const email = await newAccount(playwright);
  const unsafe = [
    '//evil.com',
    '/\\evil.com',
    'https://evil.com',
    'javascript:alert(1)',
    '/\t/evil.com',
    '/%2F%2Fevil.com', // an encoded "//"
    '/.//evil.com', // becomes "//evil.com" once the "." is removed
  ];
  for (const returnTo of unsafe) {
    const browser = await playwright.request.newContext({ baseURL: API });
    const body = await signIn(browser, email, STRONG_PASSWORD, { returnTo });
    expect(body.redirect, returnTo).toBe('/');
    await browser.dispose();
  }
});

test('I9 · AC-28 a safe returnTo is kept', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  const body = await signIn(request, email, STRONG_PASSWORD, { returnTo: '/profile?tab=security' });
  expect(body.redirect).toBe('/profile?tab=security');
});

test('I11 · AC-29 at most 10 sessions: the 11th sign-in removes the oldest', async ({ playwright }) => {
  const email = await newAccount(playwright);
  const browsers: APIRequestContext[] = [];
  for (let i = 0; i < 11; i++) {
    const browser = await playwright.request.newContext({ baseURL: API });
    await signIn(browser, email);
    browsers.push(browser);
  }
  expect(await db.countSessions(email)).toBe(10);
  expect(await isSignedIn(browsers[0]!)).toBe(false); // the first one is gone
  expect(await isSignedIn(browsers[10]!)).toBe(true);
  for (const browser of browsers) await browser.dispose();
});

test('I17 · AC-29 many sign-ins at the same moment still leave at most 10 sessions', async ({ playwright }) => {
  const email = await newAccount(playwright);
  const browsers = await Promise.all(Array.from({ length: 16 }, () => playwright.request.newContext({ baseURL: API })));
  await Promise.all(browsers.map((browser) => signIn(browser, email)));
  expect(await db.countSessions(email)).toBe(10);
  for (const browser of browsers) await browser.dispose();
});

test('S8 · AC-30 a signed-in session says who you are, never cached', async ({ request, playwright }) => {
  const username = uniqueUsername();
  const email = await newAccount(playwright, username);
  await signIn(request, email);
  const response = await request.get('/api/auth/session');
  expect(response.headers()['cache-control']).toContain('no-store');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({
    user: { id: expect.any(String), email, username },
    csrfToken: expect.any(String),
  });
});

// ── session safety ──

test('I10 · AC-31 signing in again replaces this browser’s session', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  await signIn(request, email);
  const [first] = await db.sessions(email);
  await signIn(request, email);
  const sessions = await db.sessions(email);
  expect(sessions).toHaveLength(1);
  expect(sessions[0]!.id).not.toBe(first!.id);
});

test('I12 · AC-31 an old sid replayed after rotation is anonymous, and cleared', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  await signIn(request, email);
  const oldSid = await sidOf(request);
  await signIn(request, email);
  const replay = await playwright.request.newContext({ baseURL: API, extraHTTPHeaders: { cookie: `sid=${oldSid}` } });
  const response = await replay.get('/api/auth/session');
  expect(response.status()).toBe(401); // treated as a guest
  expect(setCookie(response, 'sid')).toContain('Expires=Thu, 01 Jan 1970');
  await replay.dispose();
});

test('I13 · AC-32 a session past its end is anonymous and deleted', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  await signIn(request, email);
  await db.expireSessions(email);
  expect(await isSignedIn(request)).toBe(false);
  expect(await db.countSessions(email)).toBe(0);
});

test('I14 · AC-32 an idle session is anonymous', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  await signIn(request, email);
  await db.makeSessionsIdle(email);
  expect(await isSignedIn(request)).toBe(false);
});

test('I16 · AC-33 "last seen" is written at most once a minute', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  await signIn(request, email);
  const before = (await db.sessions(email))[0]!.last_seen_at;
  await request.get('/api/auth/session');
  await request.get('/api/auth/session');
  const after = (await db.sessions(email))[0]!.last_seen_at;
  expect(new Date(after).getTime()).toBe(new Date(before).getTime());
});

test('S5 · AC-34 a CSRF token from an earlier session stops working after signing in again', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  const { csrfToken: oldToken } = await signIn(request, email);
  const { csrfToken: newToken } = await signIn(request, email); // a new session, a new secret
  expect(newToken).not.toBe(oldToken);
  const response = await post(request, '/api/auth/signout', {}, oldToken);
  expect(response.status()).toBe(403);
  expect((await post(request, '/api/auth/signout', {}, newToken)).status()).toBe(200);
});

// The CSRF token for signed-in browsers (AC-3, AC-4). Guests need none: see S1 and S4 in the foundations tests.

test('S2 · AC-3 a signed-in POST without X-CSRF-Token is refused', async ({ request, playwright }) => {
  await signIn(request, await newAccount(playwright));
  const response = await post(request, '/api/auth/signout', {}, null);
  expect(response.status()).toBe(403);
  expect((await errorOf(response)).code).toBe('FORBIDDEN');
  expect(await isSignedIn(request)).toBe(true); // nothing changed
});

test("S3 · AC-3 another session's token is refused", async ({ request, playwright }) => {
  await signIn(request, await newAccount(playwright));
  const other = await playwright.request.newContext({ baseURL: API });
  const { csrfToken: otherToken } = await signIn(other, await newAccount(playwright)); // a real token, but for ANOTHER session
  const response = await post(request, '/api/auth/signout', {}, otherToken);
  expect(response.status()).toBe(403);
  expect(await isSignedIn(request)).toBe(true);
  await other.dispose();
});

test('S9 · AC-4 a foreign Origin is refused even with a valid token', async ({ request, playwright }) => {
  const { csrfToken } = await signIn(request, await newAccount(playwright));
  const response = await request.post('/api/auth/signout', {
    data: {},
    headers: { 'x-csrf-token': csrfToken, origin: 'https://evil.example' },
  });
  expect(response.status()).toBe(403);
  expect((await errorOf(response)).code).toBe('FORBIDDEN');
  expect(await isSignedIn(request)).toBe(true);
});

// ── sign out ──

test('O1 · AC-35, AC-68 sign out this browser: row gone, cookie cleared the same way it was set', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  await signIn(request, email);
  const response = await post(request, '/api/auth/signout', {});
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ message: 'You are signed out.' });
  const cleared = setCookie(response, 'sid') ?? '';
  for (const part of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Expires=Thu, 01 Jan 1970']) expect(cleared).toContain(part);
  expect(await db.countSessions(email)).toBe(0);
});

test('O4 · AC-36 signing out when not signed in is fine, even without a token', async ({ request }) => {
  const response = await request.post('/api/auth/signout', { data: {} });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ message: 'Already signed out.' });
});

test('O5 · AC-37 a signed-in sign-out without a token is refused', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  await signIn(request, email);
  const response = await request.post('/api/auth/signout', { data: {} });
  expect(response.status()).toBe(403);
  expect(await isSignedIn(request)).toBe(true);
});

test('O6 · AC-38 sign out has no options: any key in the body → 400, still signed in', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  await signIn(request, email);
  const response = await post(request, '/api/auth/signout', { scope: 'all' });
  expect(response.status()).toBe(400);
  expect((await errorOf(response)).code).toBe('BAD_REQUEST');
  expect(await isSignedIn(request)).toBe(true);
});

test('O9 · AC-38 a key in the body → 400 without a session too', async ({ request }) => {
  const response = await request.post('/api/auth/signout', { data: { scope: 'all' } });
  expect(response.status()).toBe(400);
  expect((await errorOf(response)).code).toBe('BAD_REQUEST');
});

test('O7 · AC-38 there is no GET sign-out', async ({ request }) => {
  expect((await request.get('/api/auth/signout')).status()).toBe(404);
});

test('O8 · AC-39 a stolen copy of the cookie dies with the sign-out', async ({ request, playwright }) => {
  const email = await newAccount(playwright);
  await signIn(request, email);
  const thief = await playwright.request.newContext({ baseURL: API, extraHTTPHeaders: { cookie: `sid=${await sidOf(request)}` } });
  expect(await isSignedIn(thief)).toBe(true);
  await post(request, '/api/auth/signout');
  expect(await isSignedIn(thief)).toBe(false);
  await thief.dispose();
});
