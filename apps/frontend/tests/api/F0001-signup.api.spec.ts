import { expect, test } from '@playwright/test';
import { db } from '../helpers/db';
import { errorOf, post, setCookie, signIn, signUpAndVerify } from '../helpers/api-client';
import { waitForCode } from '../helpers/mailpit';
import { profileFields, STRONG_PASSWORD, uniqueEmail, uniqueUsername } from '../helpers/test-data';

/** F0001-US-1 sign up — signing up and verifying (the API side). */

type Body = Record<string, unknown>;

/** Signs up in `request` and returns the code that was emailed. `extra` adds or replaces fields. */
async function signUpGetCode(request: Parameters<typeof post>[0], email: string, extra: Body = {}) {
  const since = new Date();
  const response = await post(request, '/api/auth/signup', { email, password: STRONG_PASSWORD, ...profileFields(), ...extra });
  expect(response.status(), await response.text()).toBe(201);
  return waitForCode(email, { since });
}

/** A valid sign-up body for `email`, with `extra` added or replaced. */
const body = (email: string, extra: Body = {}) => ({ email, password: STRONG_PASSWORD, ...profileFields(), ...extra });

/** A code that is certainly not `code`. */
const wrongCode = (code: string) => (code === '000000' ? '111111' : '000000');

// ── sign up ──

test('U1 · AC-7 invalid email, 7- and 129-character passwords are refused', async ({ request }) => {
  for (const sent of [
    body('not-an-email'),
    body(uniqueEmail(), { password: 'x'.repeat(7) }),
    body(uniqueEmail(), { password: 'x'.repeat(129) }),
  ]) {
    const response = await post(request, '/api/auth/signup', sent);
    expect(response.status()).toBe(400);
    const error = await errorOf(response);
    expect(error.code).toBe('BAD_REQUEST');
    expect(Object.keys(error.fields ?? {})).toHaveLength(1);
  }
  // exactly 8 characters is enough
  expect((await post(request, '/api/auth/signup', body(uniqueEmail(), { password: 'x'.repeat(8) }))).status()).toBe(201);
});

test('U2 · AC-9 a password with spaces at the ends is kept exactly', async ({ request, playwright }) => {
  const email = uniqueEmail();
  const password = `  ${STRONG_PASSWORD}  `;
  const code = await signUpGetCode(request, email, { password });
  expect((await post(request, '/api/auth/verify-email', { code })).status()).toBe(200);

  const other = await playwright.request.newContext({ baseURL: 'http://localhost:4100' });
  // The proof is signing in, which arrives with F0001-US-2. Until then the rest of this test is skipped.
  const signInExists = (await post(other, '/api/auth/signin', {})).status() !== 404;
  test.skip(!signInExists, 'the rest needs sign-in (F0001-US-2)');
  expect((await post(other, '/api/auth/signin', { email, password: STRONG_PASSWORD })).status()).toBe(401);
  await signIn(other, email, password); // only WITH the spaces
  await other.dispose();
});

test('U3 · AC-8 an extra key such as role is refused', async ({ request }) => {
  const email = uniqueEmail();
  const response = await post(request, '/api/auth/signup', body(email, { role: 'admin' }));
  expect(response.status()).toBe(400);
  expect(await db.countPending(email)).toBe(0);
});

test('U4 · AC-9 the email as password is refused', async ({ request }) => {
  const email = uniqueEmail();
  const same = await post(request, '/api/auth/signup', body(email, { password: email }));
  expect(same.status()).toBe(400);
  expect((await errorOf(same)).fields?.password).toBe('Your password must not be your email address.');
});

test('U5 · AC-10, AC-70 a valid sign-up: cookie, hashes only, the profile waits, an email, no account yet', async ({ request }) => {
  const email = uniqueEmail();
  const username = uniqueUsername();
  const response = await post(request, '/api/auth/signup', body(email, { username, bio: 'Hello!' }));
  expect(response.status()).toBe(201);
  expect(await response.json()).toEqual({ message: 'We sent a 6-digit code to your email.', next: 'verify-email' });

  const cookie = setCookie(response, 'signup_token') ?? '';
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('Path=/api/auth');
  expect(cookie).toContain('Max-Age=1800');

  const [pending] = await db.pending(email);
  expect(pending?.password_hash).toMatch(/^\$argon2id\$/); // a hash, never the password
  expect(pending?.signup_token_hash).toMatch(/^[0-9a-f]{64}$/);
  expect(pending).toMatchObject({ username, bio: 'Hello!' });
  expect((await db.otpCodes(email))[0]?.code_hash).toMatch(/^[0-9a-f]{64}$/);
  expect((await db.outboxFor(email)).map((row) => row.template)).toEqual(['signup_otp']);
  expect(await db.getUser(email)).toBeUndefined();
  expect(await db.profile(email)).toBeUndefined();
});

test('U6 · AC-11 an email that already has an account → 409, nothing saved', async ({ request, playwright }) => {
  const email = uniqueEmail();
  await signUpAndVerify(request, email);

  const other = await playwright.request.newContext({ baseURL: 'http://localhost:4100' });
  const response = await post(other, '/api/auth/signup', body(email));
  expect(response.status()).toBe(409);
  expect((await errorOf(response)).code).toBe('ACCOUNT_EXISTS');
  expect(await db.countPending(email)).toBe(0);
  await other.dispose();
});

test('U21 · AC-12 messy profile fields are tidied before they are saved', async ({ request }) => {
  const email = uniqueEmail();
  const username = uniqueUsername('Alice_');
  const response = await post(request, '/api/auth/signup', body(email, { username: `  ${username} `, bio: '    ' }));
  expect(response.status()).toBe(201);
  const [pending] = await db.pending(email);
  expect(pending).toMatchObject({ username: username.toLowerCase(), bio: null });
});

test('U22 · AC-13 bad usernames and bios → field errors, nothing saved', async ({ request }) => {
  for (const username of ['admin', 'ab', 'has space', 'émile']) {
    const email = uniqueEmail();
    const response = await post(request, '/api/auth/signup', body(email, { username }));
    expect(response.status(), username).toBe(400);
    expect((await errorOf(response)).fields?.username, username).toBeTruthy();
    expect(await db.countPending(email)).toBe(0);
  }
  const email = uniqueEmail();
  const longBio = await post(request, '/api/auth/signup', body(email, { bio: 'x'.repeat(281) }));
  expect(longBio.status()).toBe(400);
  expect((await errorOf(longBio)).fields?.bio).toBeTruthy();
  expect(await db.countPending(email)).toBe(0);
});

test('U23 · AC-14 a username another account has, in any case → 409 USERNAME_TAKEN', async ({ request, playwright }) => {
  const taken = uniqueUsername('alice_');
  const owner = await playwright.request.newContext({ baseURL: 'http://localhost:4100' });
  await signUpAndVerify(owner, uniqueEmail(), STRONG_PASSWORD, { username: taken });
  await owner.dispose();

  const email = uniqueEmail();
  const response = await post(request, '/api/auth/signup', body(email, { username: taken.toUpperCase() }));
  expect(response.status()).toBe(409);
  expect(await errorOf(response)).toMatchObject({
    code: 'USERNAME_TAKEN',
    message: 'That username is taken.',
    fields: { username: 'That username is taken.' },
  });
  expect(await db.countPending(email)).toBe(0);
});

test('U15 · AC-15 a newer sign-up for the same email in another browser replaces the older one', async ({ request, playwright }) => {
  const email = uniqueEmail();
  const other = await playwright.request.newContext({ baseURL: 'http://localhost:4100' });
  const olderCode = await signUpGetCode(request, email);
  const newerCode = await signUpGetCode(other, email);
  expect(await db.countPending(email)).toBe(1); // one waiting sign-up per email
  expect(await db.otpCodes(email)).toHaveLength(1);

  const older = await post(request, '/api/auth/verify-email', { code: olderCode });
  expect(older.status()).toBe(400);
  expect((await errorOf(older)).code).toBe('INVALID_OR_EXPIRED_CODE'); // that sign-up is gone
  expect((await post(other, '/api/auth/verify-email', { code: newerCode })).status()).toBe(200);
  await other.dispose();
});

test('U16 · AC-15 signing up again in the same browser replaces the old sign-up and its code', async ({ request }) => {
  const email = uniqueEmail();
  const oldCode = await signUpGetCode(request, email);
  const newCode = await signUpGetCode(request, email);
  expect(await db.countPending(email)).toBe(1);
  expect(await db.otpCodes(email)).toHaveLength(1);
  if (newCode !== oldCode) {
    const old = await post(request, '/api/auth/verify-email', { code: oldCode });
    expect((await errorOf(old)).code).toBe('WRONG_CODE'); // only the new code works
  }
  expect((await post(request, '/api/auth/verify-email', { code: newCode })).status()).toBe(200);
});

test('U19 · AC-16 a 4th code email in one hour → 429', async ({ request }) => {
  const email = uniqueEmail();
  for (let i = 0; i < 3; i++) await signUpGetCode(request, email); // 3 code emails
  const fourth = await post(request, '/api/auth/signup', body(email));
  expect(fourth.status()).toBe(429);
  expect((await errorOf(fourth)).code).toBe('RATE_LIMITED');
});

// ── verify ──

test('U7 · AC-17 four wrong codes count down attemptsLeft 4 → 1', async ({ request }) => {
  const email = uniqueEmail();
  const code = await signUpGetCode(request, email);
  for (const left of [4, 3, 2, 1]) {
    const response = await post(request, '/api/auth/verify-email', { code: wrongCode(code) });
    expect(response.status()).toBe(400);
    expect(await errorOf(response)).toMatchObject({ code: 'WRONG_CODE', attemptsLeft: left });
  }
});

test('U8 · AC-18 the 5th wrong code ends the sign-up', async ({ request }) => {
  const email = uniqueEmail();
  const code = await signUpGetCode(request, email);
  for (let i = 0; i < 4; i++) await post(request, '/api/auth/verify-email', { code: wrongCode(code) });
  const fifth = await post(request, '/api/auth/verify-email', { code: wrongCode(code) });
  expect(fifth.status()).toBe(400);
  expect(await errorOf(fifth)).toMatchObject({ code: 'INVALID_OR_EXPIRED_CODE', message: 'Too many wrong codes. Please sign up again.' });
  expect(setCookie(fifth, 'signup_token')).toContain('Expires=Thu, 01 Jan 1970');
  expect(await db.countPending(email)).toBe(0);
});

test('U9 · AC-19 an expired code counts as a wrong code', async ({ request }) => {
  const email = uniqueEmail();
  const code = await signUpGetCode(request, email);
  await db.expireLatestOtp(email);
  const response = await post(request, '/api/auth/verify-email', { code });
  expect(await errorOf(response)).toMatchObject({ code: 'WRONG_CODE', attemptsLeft: 4 });
});

test('U10 · AC-20 an expired sign-up must start again', async ({ request }) => {
  const email = uniqueEmail();
  const code = await signUpGetCode(request, email);
  await db.expirePendingSignup(email);
  const response = await post(request, '/api/auth/verify-email', { code });
  expect(await errorOf(response)).toMatchObject({ code: 'INVALID_OR_EXPIRED_CODE', message: 'This sign up has expired. Please start again.' });
});

test('U11 · AC-20 the right code typed in ANOTHER browser does not work', async ({ request, playwright }) => {
  const email = uniqueEmail();
  const code = await signUpGetCode(request, email);
  const deviceB = await playwright.request.newContext({ baseURL: 'http://localhost:4100' });
  const response = await post(deviceB, '/api/auth/verify-email', { code });
  expect((await errorOf(response)).code).toBe('INVALID_OR_EXPIRED_CODE');
  await deviceB.dispose();
});

test('U12 · AC-21 the right code creates the account and its profile, without signing in', async ({ request }) => {
  const email = uniqueEmail();
  const username = uniqueUsername();
  const code = await signUpGetCode(request, email, { username, bio: 'Hello!' });
  const response = await post(request, '/api/auth/verify-email', { code });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ message: 'Email verified. Please sign in.', redirect: '/signin' });
  expect(setCookie(response, 'signup_token')).toContain('Expires=Thu, 01 Jan 1970');
  expect(setCookie(response, 'sid')).toBeUndefined();
  expect(await db.getUser(email)).toBeDefined();
  expect(await db.profile(email)).toMatchObject({ username, bio: 'Hello!' });
  expect(await db.countPending(email)).toBe(0);
});

test('U13 · AC-22 two sign-ups for the same email at the same moment leave one waiting sign-up', async ({ request, playwright }) => {
  const email = uniqueEmail();
  const other = await playwright.request.newContext({ baseURL: 'http://localhost:4100' });
  const [a, b] = await Promise.all([
    post(request, '/api/auth/signup', body(email)),
    post(other, '/api/auth/signup', body(email)),
  ]);
  expect([a.status(), b.status()]).toEqual([201, 201]); // neither crashes
  expect(await db.countPending(email)).toBe(1);
  expect(await db.otpCodes(email)).toHaveLength(1);
  await other.dispose();
});

test('U14 · AC-23 a double click verifies once', async ({ request }) => {
  const email = uniqueEmail();
  const code = await signUpGetCode(request, email);
  const [a, b] = await Promise.all([
    post(request, '/api/auth/verify-email', { code }, null), // a guest: no token needed
    post(request, '/api/auth/verify-email', { code }, null),
  ]);
  expect([a.status(), b.status()].sort()).toEqual([200, 400]);
  expect(await db.countUsers(email)).toBe(1);
  expect(await db.profile(email)).toBeDefined();
});

test('U24 · AC-24 two sign-ups with the same username: the second verify gets USERNAME_TAKEN', async ({ request, playwright }) => {
  const username = uniqueUsername();
  const first = uniqueEmail('first');
  const second = uniqueEmail('second');
  const other = await playwright.request.newContext({ baseURL: 'http://localhost:4100' });
  const codeA = await signUpGetCode(request, first, { username }); // the username is free for both…
  const codeB = await signUpGetCode(other, second, { username });

  expect((await post(request, '/api/auth/verify-email', { code: codeA })).status()).toBe(200); // …until A verifies
  const late = await post(other, '/api/auth/verify-email', { code: codeB });
  expect(late.status()).toBe(409);
  expect(await errorOf(late)).toMatchObject({ code: 'USERNAME_TAKEN', message: 'That username was taken. Please sign up again.' });
  expect(setCookie(late, 'signup_token')).toContain('Expires=Thu, 01 Jan 1970');
  expect(await db.getUser(second)).toBeUndefined();
  expect(await db.countPending(second)).toBe(0);
  await other.dispose();
});

test('U25 · AC-24 the email got an account after the sign-up: verify answers ACCOUNT_EXISTS', async ({ request }) => {
  const email = uniqueEmail();
  const code = await signUpGetCode(request, email);
  // Another browser winning this race is hard to time, so put the account straight into the test database.
  await db.query('insert into users (email, password_hash) values ($1, $2)', [email, 'not-a-real-hash']);

  const late = await post(request, '/api/auth/verify-email', { code });
  expect(late.status()).toBe(409);
  expect((await errorOf(late)).code).toBe('ACCOUNT_EXISTS');
  expect(setCookie(late, 'signup_token')).toContain('Expires=Thu, 01 Jan 1970');
  expect(await db.countUsers(email)).toBe(1); // no second account
  expect(await db.countPending(email)).toBe(0);
});
