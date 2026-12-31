import { execSync } from 'node:child_process';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { SIGNUP } from '@repo/schema-types/constants/variables';
import {
  errorOf,
  expectRateLimited,
  newBrowser,
  newBrowserWithRealLimits,
  post,
  setCookie,
  signIn,
  signUpAndVerify,
} from '@repo/test-utils/api-client';
import { db as testDb, deleteTestRows } from '@repo/test-utils/db';
import { waitForCode, waitForEmail } from '@repo/test-utils/mailpit';
import { profileFields, STRONG_PASSWORD, uniqueEmail, uniqueUsername } from '@repo/test-utils/test-data';
import { db } from '@/data/db';
import { emailOutbox, otpCodes, pendingSignups, users } from '@/data/schema';
import { verifyPassword } from '@/utils/password.utils';
import { generateToken, hashOtp, sha256 } from '@/utils/security.utils';
import { signUpService } from '../services/sign-up.service';
import { verifyEmailService } from '../services/verify-email.service';

/**
 * F0001-US-1 — A visitor can sign up.
 * As the first story, it also tests what every endpoint stands on: health, error replies and the email worker.
 *
 *   API          TC-1001 to TC-1021   real HTTP requests
 *   Integration  TC-2001 to TC-2016   the services and the worker, called without a request
 */

test.describe.configure({ mode: 'parallel' }); // every test makes its own visitor, so they can run side by side

test.afterAll(deleteTestRows);

type Body = Record<string, unknown>;

const COOKIE_CLEARED = 'Expires=Thu, 01 Jan 1970';

/** A code that is certainly not `code`. */
const wrongCode = (code: string) => (code === '000000' ? '111111' : '000000');

// ═════════════════════════════════ API ═════════════════════════════════

test.describe('API', () => {
  /** A valid sign-up body for `email`, with `extra` added or replaced. */
  const body = (email: string, extra: Body = {}) => ({ email, password: STRONG_PASSWORD, ...profileFields(), ...extra });

  /** Signs up through the API and returns the code that was emailed. */
  async function signUpGetCode(request: APIRequestContext, email: string, extra: Body = {}) {
    const since = new Date();
    const res = await post(request, '/api/auth/signup', body(email, extra));
    expect(res.status(), await res.text()).toBe(201);
    return waitForCode(email, { since });
  }

  // ── what every endpoint stands on ──

  test('F0001-TC-1001 (F0001-AC-1): Health check: answers ok', async ({ request }) => {
    const res = await request.get('/api/health');

    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  test('F0001-TC-1002 (F0001-AC-2, F0001-AC-69): Session check: a guest gets 401, no token, no cookie, never cached', async ({ request }) => {
    const res = await request.get('/api/auth/session');

    expect(res.status()).toBe(401);
    expect(await errorOf(res)).toEqual({ code: 'UNAUTHORIZED', message: 'Please sign in to continue.' });
    expect(res.headers()['cache-control']).toContain('no-store');
    // Like every 401, the reply clears sid, just in case: a delete, not a new cookie.
    const cookies = res.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map((h) => h.value);
    for (const cookie of cookies) expect(cookie).toMatch(/^sid=;.*Expires=Thu, 01 Jan 1970/);
  });

  test('F0001-TC-1003 (F0001-AC-4): Origin check: a guest request from another website is refused', async ({ request }) => {
    // A guest has no CSRF token: the Origin check is what protects sign-up, verify-email and sign-in.
    const forged = await request.post('/api/auth/signup', { data: {}, headers: { origin: 'https://evil.example' } });
    expect(forged.status()).toBe(403);
    expect((await errorOf(forged)).code).toBe('FORBIDDEN');

    // From our own website it gets through: the 400 comes from the empty body.
    const ours = await request.post('/api/auth/signup', { data: {}, headers: { origin: 'http://localhost:3100' } });
    expect(ours.status()).toBe(400);
  });

  test('F0001-TC-1004 (F0001-AC-64): Error replies: an unknown route answers 404 as JSON', async ({ request }) => {
    const res = await request.get('/api/nope');

    expect(res.status()).toBe(404);
    expect((await errorOf(res)).code).toBe('NOT_FOUND');
  });

  test('F0001-TC-1005 (F0001-AC-64): Error replies: malformed JSON is 400 and a 20 kB body is 413', async ({ request }) => {
    const headers = { 'content-type': 'application/json' };

    const bad = await request.post('/api/auth/signup', { data: '{bad', headers });
    expect(bad.status()).toBe(400);
    expect(await errorOf(bad)).toEqual({ code: 'BAD_REQUEST', message: 'Please fix the highlighted fields.' });

    const big = await request.post('/api/auth/signup', { data: JSON.stringify({ email: 'a'.repeat(20_000) }), headers });
    expect(big.status()).toBe(413);
    expect((await errorOf(big)).code).toBe('PAYLOAD_TOO_LARGE');
  });

  // ── sign up ──

  test('F0001-TC-1006 (F0001-AC-7): Sign up: an invalid email and a 7- or 129-character password are refused', async ({ request }) => {
    for (const sent of [
      body('not-an-email'),
      body(uniqueEmail(), { password: 'x'.repeat(7) }),
      body(uniqueEmail(), { password: 'x'.repeat(129) }),
    ]) {
      const res = await post(request, '/api/auth/signup', sent);
      expect(res.status()).toBe(400);
      const error = await errorOf(res);
      expect(error.code).toBe('BAD_REQUEST');
      expect(Object.keys(error.fields ?? {})).toHaveLength(1);
      expect(await testDb.countPending(sent.email)).toBe(0); // nothing saved
    }

    // Exactly 8 characters is enough.
    const shortest = await post(request, '/api/auth/signup', body(uniqueEmail(), { password: 'x'.repeat(8) }));
    expect(shortest.status()).toBe(201);
  });

  test('F0001-TC-1007 (F0001-AC-8): Sign up: an extra key such as role is refused', async ({ request }) => {
    const email = uniqueEmail();
    const res = await post(request, '/api/auth/signup', body(email, { role: 'admin' }));

    expect(res.status()).toBe(400);
    expect(await testDb.countPending(email)).toBe(0);
  });

  test('F0001-TC-1008 (F0001-AC-9): Sign up: the email as password is refused', async ({ request }) => {
    const email = uniqueEmail();
    const res = await post(request, '/api/auth/signup', body(email, { password: email }));

    expect(res.status()).toBe(400);
    expect((await errorOf(res)).fields?.password).toBe('Your password must not be your email address.');
  });

  test('F0001-TC-1009 (F0001-AC-9): Sign up: spaces around a password are kept', async ({ request }) => {
    // 1. CREATE an account whose password starts and ends with spaces
    const email = uniqueEmail();
    const password = `  ${STRONG_PASSWORD}  `;
    await signUpAndVerify(request, email, password);

    // 2. SIGN IN without and with the spaces
    const other = await newBrowser();
    // Signing in arrives with F0001-US-2. Until then the rest of this test is skipped.
    const signInExists = (await post(other, '/api/auth/signin', {})).status() !== 404;
    test.skip(!signInExists, 'the rest needs sign-in (F0001-US-2)');
    expect((await post(other, '/api/auth/signin', { email, password: STRONG_PASSWORD })).status()).toBe(401);
    await signIn(other, email, password); // only this one works
    await other.dispose();
  });

  test('F0001-TC-1010 (F0001-AC-10): Sign up: a valid sign-up answers 201 with the signup_token cookie', async ({ request }) => {
    const res = await post(request, '/api/auth/signup', body(uniqueEmail()));

    expect(res.status()).toBe(201);
    expect(await res.json()).toEqual({ message: 'We sent a 6-digit code to your email.', next: 'verify-email' });
    const cookie = setCookie(res, 'signup_token') ?? '';
    for (const part of ['HttpOnly', 'Path=/api/auth', 'Max-Age=1800']) expect(cookie).toContain(part);
  });

  test('F0001-TC-1011 (F0001-AC-11): Sign up: an email that already has an account gets 409', async ({ request }) => {
    // 1. CREATE the account
    const email = uniqueEmail();
    await signUpAndVerify(request, email);

    // 2. SEND a sign-up with the same email from another browser
    const other = await newBrowser();
    const res = await post(other, '/api/auth/signup', body(email));

    // 3. CHECK
    expect(res.status()).toBe(409);
    expect((await errorOf(res)).code).toBe('ACCOUNT_EXISTS');
    expect(await testDb.countPending(email)).toBe(0);
    await other.dispose();
  });

  test('F0001-TC-1012 (F0001-AC-12): Sign up: messy profile fields are tidied', async ({ request }) => {
    const email = uniqueEmail();
    const username = uniqueUsername('Alice_');
    const res = await post(request, '/api/auth/signup', body(email, { username: `  ${username} `, bio: '    ' }));

    expect(res.status()).toBe(201);
    expect((await testDb.pending(email))[0]).toMatchObject({ username: username.toLowerCase(), bio: null });
  });

  test('F0001-TC-1013 (F0001-AC-13): Sign up: bad usernames and a long bio get field errors', async ({ request }) => {
    for (const username of ['admin', 'ab', 'has space', 'émile']) {
      const email = uniqueEmail();
      const res = await post(request, '/api/auth/signup', body(email, { username }));
      expect(res.status(), username).toBe(400);
      expect((await errorOf(res)).fields?.username, username).toBeTruthy();
      expect(await testDb.countPending(email)).toBe(0);
    }

    const email = uniqueEmail();
    const longBio = await post(request, '/api/auth/signup', body(email, { bio: 'x'.repeat(281) }));
    expect(longBio.status()).toBe(400);
    expect((await errorOf(longBio)).fields?.bio).toBeTruthy();
    expect(await testDb.countPending(email)).toBe(0);
  });

  test('F0001-TC-1014 (F0001-AC-14): Sign up: a username another account has, in any case, gets 409', async ({ request }) => {
    // 1. CREATE an account that owns the username
    const taken = uniqueUsername('alice_');
    const owner = await newBrowser();
    await signUpAndVerify(owner, uniqueEmail(), STRONG_PASSWORD, { username: taken });
    await owner.dispose();

    // 2. SEND a sign-up with it, in capital letters
    const email = uniqueEmail();
    const res = await post(request, '/api/auth/signup', body(email, { username: taken.toUpperCase() }));

    // 3. CHECK
    expect(res.status()).toBe(409);
    expect(await errorOf(res)).toMatchObject({
      code: 'USERNAME_TAKEN',
      message: 'That username is taken.',
      fields: { username: 'That username is taken.' },
    });
    expect(await testDb.countPending(email)).toBe(0);
  });

  // ── verify the email ──

  test('F0001-TC-1015 (F0001-AC-17, F0001-AC-18): Verify email: wrong codes count down, and the 5th clears the cookie', async ({ request }) => {
    const code = await signUpGetCode(request, uniqueEmail());

    for (const attemptsLeft of [4, 3, 2, 1]) {
      const res = await post(request, '/api/auth/verify-email', { code: wrongCode(code) });
      expect(res.status()).toBe(400);
      expect(await errorOf(res)).toMatchObject({ code: 'WRONG_CODE', attemptsLeft });
    }

    const fifth = await post(request, '/api/auth/verify-email', { code: wrongCode(code) });
    expect(fifth.status()).toBe(400);
    expect(await errorOf(fifth)).toMatchObject({
      code: 'INVALID_OR_EXPIRED_CODE',
      message: 'Too many wrong codes. Please sign up again.',
    });
    expect(setCookie(fifth, 'signup_token')).toContain(COOKIE_CLEARED);
  });

  test('F0001-TC-1016 (F0001-AC-20): Verify email: the right code typed in another browser is refused', async ({ request }) => {
    const code = await signUpGetCode(request, uniqueEmail());

    const other = await newBrowser(); // it has no signup_token cookie
    const res = await post(other, '/api/auth/verify-email', { code });

    expect(res.status()).toBe(400);
    expect((await errorOf(res)).code).toBe('INVALID_OR_EXPIRED_CODE');
    await other.dispose();
  });

  test('F0001-TC-1017 (F0001-AC-21): Verify email: the right code answers 200 without signing in', async ({ request }) => {
    const code = await signUpGetCode(request, uniqueEmail());
    const res = await post(request, '/api/auth/verify-email', { code });

    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ message: 'Email verified. Please sign in.', redirect: '/signin' });
    expect(setCookie(res, 'signup_token')).toContain(COOKIE_CLEARED);
    expect(setCookie(res, 'sid')).toBeUndefined();
  });

  test('F0001-TC-1018 (F0001-AC-24): Verify email: a username taken in the meantime gets 409', async ({ request }) => {
    // 1. CREATE two waiting sign-ups with the same username (it is still free for both)
    const username = uniqueUsername();
    const other = await newBrowser();
    const codeA = await signUpGetCode(request, uniqueEmail('first'), { username });
    const codeB = await signUpGetCode(other, uniqueEmail('second'), { username });

    // 2. SEND both codes: the first one gets the username
    expect((await post(request, '/api/auth/verify-email', { code: codeA })).status()).toBe(200);
    const late = await post(other, '/api/auth/verify-email', { code: codeB });

    // 3. CHECK the second one
    expect(late.status()).toBe(409);
    expect(await errorOf(late)).toMatchObject({
      code: 'USERNAME_TAKEN',
      message: 'That username was taken. Please sign up again.',
    });
    expect(setCookie(late, 'signup_token')).toContain(COOKIE_CLEARED);
    await other.dispose();
  });

  test('F0001-TC-1019 (F0001-AC-24): Verify email: an email that got an account in the meantime gets 409', async ({ request }) => {
    // 1. CREATE a waiting sign-up, then an account with the same email (straight into the database)
    const email = uniqueEmail();
    const code = await signUpGetCode(request, email);
    await db.insert(users).values({ email, passwordHash: 'not-a-real-hash' });

    // 2. SEND the right code
    const late = await post(request, '/api/auth/verify-email', { code });

    // 3. CHECK
    expect(late.status()).toBe(409);
    expect((await errorOf(late)).code).toBe('ACCOUNT_EXISTS');
    expect(setCookie(late, 'signup_token')).toContain(COOKIE_CLEARED);
  });

  // ── rate limits (the server with the real limits) ──

  test('F0001-TC-1020 (F0001-AC-67): Rate limit: the 11th sign-up from one IP in an hour gets 429', async () => {
    const browser = await newBrowserWithRealLimits();
    for (let i = 1; i <= 10; i++) {
      // An empty body is refused with 400, but it still counts: the limit is checked before the fields.
      expect((await browser.post('/api/auth/signup', { data: {} })).status(), `attempt ${i}`).toBe(400);
    }
    await expectRateLimited(await browser.post('/api/auth/signup', { data: body(uniqueEmail()) }));
    await browser.dispose();
  });

  test('F0001-TC-1021 (F0001-AC-67): Rate limit: the 11th code for one sign-up gets 429', async () => {
    // 1. CREATE a real sign-up, to get its signup_token cookie
    const visitor = await newBrowserWithRealLimits();
    expect((await visitor.post('/api/auth/signup', { data: body(uniqueEmail()) })).status()).toBe(201);
    const { cookies } = await visitor.storageState();
    const cookie = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    await visitor.dispose();

    // 2. SEND that same cookie 11 times. (After 5 wrong codes the server clears the cookie, so we send it
    //    by hand: an attacker would simply keep sending it too.)
    const attacker = await newBrowserWithRealLimits({ cookie });
    for (let i = 1; i <= 10; i++) {
      const res = await attacker.post('/api/auth/verify-email', { data: { code: '000000' } });
      expect(res.status(), `attempt ${i}`).toBe(400);
    }
    await expectRateLimited(await attacker.post('/api/auth/verify-email', { data: { code: '000000' } }));
    await attacker.dispose();
  });
});

// ═════════════════════════════ Integration ═════════════════════════════

test.describe('Integration', () => {
  const CODE = '123456';
  const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);

  /** What the controller passes to signUpService: fields that are already checked and tidied. */
  const signUpInput = (email: string, extra: { existingSignupToken?: string; username?: string } = {}) => ({
    email,
    password: STRONG_PASSWORD,
    username: uniqueUsername(),
    bio: 'Hello!',
    ...extra,
  });

  /** INSERTs a waiting sign-up whose code is 123456. Returns the token its browser would hold in the cookie. */
  async function insertPending(
    email: string,
    options: { username?: string; attempts?: number; expiresAt?: Date; codeExpiresAt?: Date } = {},
  ) {
    const signupToken = generateToken();
    const [pending] = await db
      .insert(pendingSignups)
      .values({
        signupTokenHash: sha256(signupToken),
        email,
        passwordHash: 'not-a-real-hash',
        username: options.username ?? uniqueUsername(),
        bio: 'Hello!',
        attempts: options.attempts ?? 0,
        expiresAt: options.expiresAt ?? inMinutes(30),
      })
      .returning();
    await db.insert(otpCodes).values({
      pendingSignupId: pending!.id,
      codeHash: hashOtp(CODE),
      expiresAt: options.codeExpiresAt ?? inMinutes(10),
    });
    return signupToken;
  }

  // ── the email worker (it runs inside the test server) ──

  test('F0001-TC-2001 (F0001-AC-6): Email worker: a sent email no longer holds the code', async () => {
    // 1. CREATE a waiting email
    const email = uniqueEmail('outbox');
    const payload = { code: CODE, expiresAt: inMinutes(10).toISOString() };
    await db.insert(emailOutbox).values({ toEmail: email, template: 'signup_otp', payload });

    // 2. WAIT for the worker to send it
    await waitForEmail(email);

    // 3. CHECK the row
    await expect.poll(async () => (await testDb.outboxFor(email))[0]?.status).toBe('sent');
    expect((await testDb.outboxFor(email))[0]?.payload).toEqual({});
  });

  test('F0001-TC-2002 (F0001-AC-6): Email worker: a code that expired before sending is never sent', async () => {
    const email = uniqueEmail('outbox');
    const payload = { code: CODE, expiresAt: new Date().toISOString() };
    await db.insert(emailOutbox).values({ toEmail: email, template: 'signup_otp', payload });

    await expect.poll(async () => (await testDb.outboxFor(email))[0]?.status, { timeout: 15_000 }).toBe('failed');
    expect((await testDb.outboxFor(email))[0]?.payload).toEqual({});
  });

  /**
   * This one stops the REAL Mailpit container, so it only runs when you ask for it, on its own:
   *   MAIL_OUTAGE=1 npm test -w backend -- --grep TC-2003
   * Set MAIL_CONTAINER if your container is not called authproject-mail.
   */
  test('F0001-TC-2003 (F0001-AC-5): Email worker: with the mail server down, sign-up works and the email is sent later', async () => {
    test.skip(!process.env.MAIL_OUTAGE, 'opt-in: set MAIL_OUTAGE=1');
    const container = process.env.MAIL_CONTAINER ?? 'authproject-mail';
    const email = uniqueEmail('outage');

    execSync(`docker stop ${container}`);
    try {
      await signUpService(signUpInput(email)); // the user doesn't notice anything

      // The worker tried, failed, and planned a retry about 30 s later.
      await expect.poll(async () => (await testDb.outboxFor(email))[0]?.attempts, { timeout: 15_000 }).toBe(1);
      const row = (await testDb.outboxFor(email))[0]!;
      expect(row.status).toBe('pending');
      expect(row.next_attempt_at.getTime()).toBeGreaterThan(Date.now() + 20_000);
    } finally {
      execSync(`docker start ${container}`);
    }

    await new Promise((resolve) => setTimeout(resolve, 2000)); // Mailpit needs a moment to start
    await testDb.retryEmailsNow(email); // don't wait the 30 s
    await expect.poll(async () => (await testDb.outboxFor(email))[0]?.status, { timeout: 20_000 }).toBe('sent');
    await waitForEmail(email);
  });

  // ── sign up ──

  test('F0001-TC-2004 (F0001-AC-10, F0001-AC-70): Sign up: saves only hashes, queues the email, makes no account yet', async () => {
    // 1. RUN the real service
    const email = uniqueEmail();
    const input = signUpInput(email);
    const { rawSignupToken } = await signUpService(input);

    // 2. READ the rows back and check them
    const [pending] = await testDb.pending(email);
    expect(pending).toMatchObject({ username: input.username, bio: 'Hello!', signup_token_hash: sha256(rawSignupToken) });
    expect(pending?.password_hash).toMatch(/^\$argon2id\$/); // a hash, never the password
    expect(await verifyPassword(pending!.password_hash, STRONG_PASSWORD)).toBe(true);
    expect((await testDb.otpCodes(email))[0]?.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect((await testDb.outboxFor(email)).map((row) => row.template)).toEqual(['signup_otp']);
    expect(await testDb.getUser(email)).toBeUndefined();
    expect(await testDb.profile(email)).toBeUndefined();
  });

  test('F0001-TC-2005 (F0001-AC-15): Sign up: a newer sign-up from another browser replaces the older one', async () => {
    // 1. CREATE a waiting sign-up
    const email = uniqueEmail();
    const olderToken = await insertPending(email);

    // 2. RUN the service for a browser without a cookie
    const since = new Date();
    const { rawSignupToken: newerToken } = await signUpService(signUpInput(email));
    expect(await testDb.countPending(email)).toBe(1); // still one waiting sign-up per email
    expect(await testDb.otpCodes(email)).toHaveLength(1);

    // 3. CHECK: the older browser must start again, the newer one can verify
    await expect(verifyEmailService({ code: CODE, signupToken: olderToken })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_OR_EXPIRED_CODE',
    });
    await verifyEmailService({ code: await waitForCode(email, { since }), signupToken: newerToken });
    expect(await testDb.countUsers(email)).toBe(1);
  });

  test('F0001-TC-2006 (F0001-AC-15): Sign up: signing up again in the same browser replaces the sign-up and its code', async () => {
    // 1. CREATE this browser's first sign-up, with another email
    const firstEmail = uniqueEmail('first');
    const existingSignupToken = await insertPending(firstEmail);

    // 2. RUN the service again and again in that browser
    const email = uniqueEmail();
    const second = await signUpService(signUpInput(email, { existingSignupToken }));
    const oldHash = (await testDb.otpCodes(email))[0]!.code_hash;
    await signUpService(signUpInput(email, { existingSignupToken: second.rawSignupToken }));

    // 3. CHECK: only the last sign-up and its code are left
    expect(await testDb.countPending(firstEmail)).toBe(0);
    expect(await testDb.countPending(email)).toBe(1);
    const codes = await testDb.otpCodes(email);
    expect(codes).toHaveLength(1);
    expect(codes[0]!.code_hash).not.toBe(oldHash);
    await expect(verifyEmailService({ code: CODE, signupToken: second.rawSignupToken })).rejects.toMatchObject({
      code: 'INVALID_OR_EXPIRED_CODE',
    });
  });

  test('F0001-TC-2007 (F0001-AC-16): Sign up: the 4th code email in an hour is refused', async () => {
    // 1. CREATE the emails already sent to this address: 2 in the last hour, 1 long ago
    const email = uniqueEmail();
    const sent = { toEmail: email, template: 'signup_otp' as const, payload: {}, status: 'sent' as const };
    await db.insert(emailOutbox).values([
      { ...sent, createdAt: inMinutes(-10) },
      { ...sent, createdAt: inMinutes(-50) },
      { ...sent, createdAt: inMinutes(-70) }, // more than an hour ago: doesn't count
    ]);

    // 2. RUN: the 3rd one is allowed, the 4th isn't
    await signUpService(signUpInput(email));
    const refused = signUpService(signUpInput(email));

    // 3. CHECK: try again when the oldest one is an hour old, in about 10 minutes
    await expect(refused).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    const { options } = (await refused.catch((error: unknown) => error)) as { options: { extra: { retryAfter: number } } };
    expect(options.extra.retryAfter).toBeGreaterThan(9 * 60);
    expect(options.extra.retryAfter).toBeLessThanOrEqual(10 * 60);
  });

  // ── verify the email ──

  test('F0001-TC-2008 (F0001-AC-17): Verify email: each wrong code uses up one attempt', async () => {
    const email = uniqueEmail();
    const signupToken = await insertPending(email);

    for (const attemptsLeft of [4, 3, 2, 1]) {
      await expect(verifyEmailService({ code: wrongCode(CODE), signupToken })).rejects.toMatchObject({
        code: 'WRONG_CODE',
        options: { extra: { attemptsLeft } },
      });
      expect((await testDb.pending(email))[0]?.attempts).toBe(SIGNUP.MAX_WRONG_CODES - attemptsLeft);
    }
  });

  test('F0001-TC-2009 (F0001-AC-18): Verify email: the 5th wrong code deletes the sign-up', async () => {
    const email = uniqueEmail();
    const signupToken = await insertPending(email, { attempts: 4 });

    await expect(verifyEmailService({ code: wrongCode(CODE), signupToken })).rejects.toMatchObject({
      code: 'INVALID_OR_EXPIRED_CODE',
      message: 'Too many wrong codes. Please sign up again.',
    });
    expect(await testDb.countPending(email)).toBe(0);
  });

  test('F0001-TC-2010 (F0001-AC-19): Verify email: an expired code counts as a wrong code', async () => {
    const email = uniqueEmail();
    const signupToken = await insertPending(email, { codeExpiresAt: inMinutes(-1) });

    await expect(verifyEmailService({ code: CODE, signupToken })).rejects.toMatchObject({
      status: 400,
      code: 'WRONG_CODE',
      options: { extra: { attemptsLeft: 4 } },
    });
  });

  test('F0001-TC-2011 (F0001-AC-20): Verify email: an expired sign-up must start again', async () => {
    const email = uniqueEmail();
    const signupToken = await insertPending(email, { expiresAt: inMinutes(-1) });

    await expect(verifyEmailService({ code: CODE, signupToken })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_OR_EXPIRED_CODE',
      message: 'This sign up has expired. Please start again.',
    });
    expect(await testDb.getUser(email)).toBeUndefined();
  });

  test('F0001-TC-2012 (F0001-AC-21): Verify email: the right code creates the account and its profile', async () => {
    const email = uniqueEmail();
    const username = uniqueUsername();
    const signupToken = await insertPending(email, { username });

    await verifyEmailService({ code: CODE, signupToken });

    expect(await testDb.getUser(email)).toBeDefined();
    expect(await testDb.profile(email)).toMatchObject({ username, bio: 'Hello!' });
    expect(await testDb.countPending(email)).toBe(0);
    expect(await testDb.countSessions(email)).toBe(0); // not signed in
  });

  // ── two things at the same moment ──

  test('F0001-TC-2013 (F0001-AC-22): Sign up: two at the same moment for one email leave one waiting sign-up', async () => {
    const email = uniqueEmail();
    await Promise.all([signUpService(signUpInput(email)), signUpService(signUpInput(email))]); // neither crashes

    expect(await testDb.countPending(email)).toBe(1);
    expect(await testDb.otpCodes(email)).toHaveLength(1);
  });

  test('F0001-TC-2014 (F0001-AC-23): Verify email: a double click creates one account', async () => {
    const email = uniqueEmail();
    const signupToken = await insertPending(email);

    const results = await Promise.allSettled([
      verifyEmailService({ code: CODE, signupToken }),
      verifyEmailService({ code: CODE, signupToken }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((result) => result.status === 'rejected')?.reason).toMatchObject({ status: 400 });
    expect(await testDb.countUsers(email)).toBe(1);
    expect(await testDb.profile(email)).toBeDefined();
  });

  test('F0001-TC-2015 (F0001-AC-24): Verify email: when the username was taken, no account is created', async () => {
    // 1. CREATE two waiting sign-ups with the same username
    const username = uniqueUsername();
    const [first, second] = [uniqueEmail('first'), uniqueEmail('second')];
    const firstToken = await insertPending(first, { username });
    const secondToken = await insertPending(second, { username });

    // 2. RUN: the first one gets the username
    await verifyEmailService({ code: CODE, signupToken: firstToken });
    await expect(verifyEmailService({ code: CODE, signupToken: secondToken })).rejects.toMatchObject({
      status: 409,
      code: 'USERNAME_TAKEN',
    });

    // 3. CHECK: nothing of the second one is left
    expect(await testDb.getUser(second)).toBeUndefined();
    expect(await testDb.countPending(second)).toBe(0);
  });

  test('F0001-TC-2016 (F0001-AC-24): Verify email: when the email got an account, no second one is created', async () => {
    const email = uniqueEmail();
    const signupToken = await insertPending(email);
    await db.insert(users).values({ email, passwordHash: 'not-a-real-hash' });

    await expect(verifyEmailService({ code: CODE, signupToken })).rejects.toMatchObject({ status: 409, code: 'ACCOUNT_EXISTS' });

    expect(await testDb.countUsers(email)).toBe(1);
    expect(await testDb.countPending(email)).toBe(0);
  });
});
