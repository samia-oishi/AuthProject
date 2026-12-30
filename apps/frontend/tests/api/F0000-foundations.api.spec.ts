import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { db } from '../helpers/db';
import { errorOf, post } from '../helpers/api-client';
import { waitForEmail } from '../helpers/mailpit';
import { profileFields, STRONG_PASSWORD, uniqueEmail } from '../helpers/test-data';

/** F0001-US-1 foundations — FR-1 to FR-7 (the API side). Test name = test id · the FRD AC it proves. */

test('S0 · AC-1 health check says ok', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
});

test('S1 · AC-2, AC-69 a guest gets 401 UNAUTHORIZED, no token, no cookie, never cached', async ({ request }) => {
  const response = await request.get('/api/auth/session');
  expect(response.status()).toBe(401);
  expect(await errorOf(response)).toEqual({ code: 'UNAUTHORIZED', message: 'Please sign in to continue.' });
  expect(response.headers()['cache-control']).toContain('no-store');
  // Nothing is created for a guest. (Like every 401, the reply clears sid, just in case: a delete, not a new cookie.)
  const cookies = response.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map((h) => h.value);
  for (const cookie of cookies) expect(cookie).toMatch(/^sid=;.*Expires=Thu, 01 Jan 1970/);
});

test('S4 · AC-4 a guest POST from a foreign website is refused; from our site it gets through', async ({ request }) => {
  // A guest has no CSRF token: the Origin check is what protects sign-up, verify-email and sign-in.
  // (S9 in the F0001-US-2 tests checks the same for a signed-in browser with a valid token.)
  const forged = await request.post('/api/auth/signup', { data: {}, headers: { origin: 'https://evil.example' } });
  expect(forged.status()).toBe(403);
  expect((await errorOf(forged)).code).toBe('FORBIDDEN');
  // From our own site the CSRF check lets it through: the reply comes from the route (404 before sign-up is built, 400 after).
  const ours = await request.post('/api/auth/signup', { data: {}, headers: { origin: 'http://localhost:3100' } });
  expect(ours.status()).not.toBe(403);
});

test('S6 · AC-64 an unknown route answers 404 as JSON', async ({ request }) => {
  const response = await request.get('/api/nope');
  expect(response.status()).toBe(404);
  expect((await errorOf(response)).code).toBe('NOT_FOUND');
});

test('S7 · AC-64 malformed JSON → 400, a 20 kB body → 413', async ({ request }) => {
  const headers = { 'content-type': 'application/json' };
  const bad = await request.post('/api/auth/signup', { data: '{bad', headers });
  expect(bad.status()).toBe(400);
  expect(await errorOf(bad)).toEqual({ code: 'BAD_REQUEST', message: 'Please fix the highlighted fields.' });
  const big = await request.post('/api/auth/signup', { data: JSON.stringify({ email: 'a'.repeat(20_000) }), headers });
  expect(big.status()).toBe(413);
  expect((await errorOf(big)).code).toBe('PAYLOAD_TOO_LARGE');
});

test('M1 · AC-6 a sent code email no longer holds the code', async () => {
  const email = uniqueEmail('outbox');
  const since = new Date();
  const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
  await db.queueEmail(email, 'signup_otp', { code: '123456', expiresAt });
  await waitForEmail(email, { since });
  await expect.poll(async () => (await db.outboxFor(email))[0]?.status).toBe('sent');
  expect((await db.outboxFor(email))[0]?.payload).toEqual({});
});

test('M3 · AC-6 a code that expired before sending is never sent', async () => {
  const email = uniqueEmail('outbox');
  const expiresAt = new Date().toISOString();
  await db.queueEmail(email, 'signup_otp', { code: '123456', expiresAt });
  await expect.poll(async () => (await db.outboxFor(email))[0]?.status, { timeout: 15_000 }).toBe('failed');
  expect((await db.outboxFor(email))[0]?.payload).toEqual({});
});

/**
 * M2 stops the REAL Mailpit container, so it only runs when you ask for it, on its own:
 *   MAIL_OUTAGE=1 npx playwright test -g M2 --project=api
 * Set MAIL_CONTAINER if your container is not called authproject-mail.
 */
test('M2 · AC-5 the mail server is down: the request still works, the email waits and is sent later', async ({ request }) => {
  test.skip(!process.env.MAIL_OUTAGE, 'opt-in: set MAIL_OUTAGE=1');
  const container = process.env.MAIL_CONTAINER ?? 'authproject-mail';
  const email = uniqueEmail('outage');

  execSync(`docker stop ${container}`);
  try {
    const response = await post(request, '/api/auth/signup', { email, password: STRONG_PASSWORD, ...profileFields() });
    expect(response.status()).toBe(201); // the user doesn't notice anything

    // The worker tried, failed, and planned a retry about 30 s later.
    await expect.poll(async () => (await db.outboxFor(email))[0]?.attempts, { timeout: 15_000 }).toBe(1);
    const row = (await db.outboxFor(email))[0]!;
    expect(row.status).toBe('pending');
    expect(row.next_attempt_at.getTime()).toBeGreaterThan(Date.now() + 20_000);
  } finally {
    execSync(`docker start ${container}`);
  }

  await new Promise((resolve) => setTimeout(resolve, 2000)); // Mailpit needs a moment to start
  await db.retryEmailsNow(email); // don't wait the 30 s
  await expect.poll(async () => (await db.outboxFor(email))[0]?.status, { timeout: 20_000 }).toBe('sent');
  await waitForEmail(email);
});
