import { expect, test, type APIRequestContext } from '@playwright/test';
import { db } from '../helpers/db';
import { errorOf, patch, signIn, signUpAndVerify } from '../helpers/api-client';
import { STRONG_PASSWORD, uniqueEmail, uniqueUsername } from '../helpers/test-data';

/** F0001-US-3 — view and edit the profile (the API side). The profile itself is made at sign-up. */

/** A new account with this profile, signed in in `request`. */
async function signedIn(request: APIRequestContext, profile: Record<string, unknown> = {}) {
  const email = uniqueEmail();
  const fields = { username: uniqueUsername('alice_'), bio: 'Hello!', ...profile };
  await signUpAndVerify(request, email, STRONG_PASSWORD, fields);
  await signIn(request, email, STRONG_PASSWORD);
  return { email, ...fields };
}

const getProfile = async (request: APIRequestContext) =>
  ((await (await request.get('/api/profile')).json()) as { profile: Record<string, unknown> }).profile;

// ── view ──

test('P1 · AC-40 the profile holds the fields typed at sign-up', async ({ request }) => {
  const { username } = await signedIn(request);
  const response = await request.get('/api/profile');
  expect(response.status()).toBe(200);
  const { profile } = (await response.json()) as { profile: Record<string, unknown> };
  expect(profile).toEqual({
    username,
    bio: 'Hello!',
    createdAt: expect.any(String),
    updatedAt: expect.any(String),
  });
  expect(profile).not.toHaveProperty('userId'); // the reply never shows ids
});

test('P10 · AC-62 not signed in → 401 on every profile route', async ({ request }) => {
  expect((await request.get('/api/profile')).status()).toBe(401);
  expect((await patch(request, '/api/profile', { bio: 'X' })).status()).toBe(401);
});

// ── edit ──

test('P2 · AC-41 change only the bio: the other fields stay the same', async ({ request }) => {
  const { username } = await signedIn(request);
  const response = await patch(request, '/api/profile', { bio: 'New bio' });
  expect(response.status()).toBe(200);
  const expected = { username, bio: 'New bio' };
  expect(((await response.json()) as { profile: unknown }).profile).toMatchObject(expected);
  expect(await getProfile(request)).toMatchObject(expected); // and in a following GET
});

test('P5 · AC-42 invalid values → field errors, nothing changes', async ({ request }) => {
  const { email, username: mine } = await signedIn(request);
  for (const username of ['admin', 'ab', 'has space', 'émile']) {
    const response = await patch(request, '/api/profile', { username });
    expect(response.status(), username).toBe(400);
    expect((await errorOf(response)).fields?.username, username).toBeTruthy();
  }
  const longBio = await patch(request, '/api/profile', { bio: 'x'.repeat(281) });
  expect(longBio.status()).toBe(400);
  expect((await errorOf(longBio)).fields?.bio).toBeTruthy();
  expect(await db.profile(email)).toMatchObject({ username: mine, bio: 'Hello!' });
});

test('P6 · AC-42, AC-63 PATCH with nothing, an unknown key, or userId → 400, nothing changes', async ({ request }) => {
  const { email, username: mine } = await signedIn(request);
  for (const sent of [{}, { nickname: 'x' }, { userId: '00000000-0000-4000-8000-000000000000', bio: 'Hacked' }]) {
    const response = await patch(request, '/api/profile', sent);
    expect(response.status(), JSON.stringify(sent)).toBe(400);
  }
  expect(await db.profile(email)).toMatchObject({ username: mine, bio: 'Hello!' });
});

test('P4 · AC-43 a username someone else has, in any case → 409 USERNAME_TAKEN', async ({ request, playwright }) => {
  const owner = await playwright.request.newContext({ baseURL: 'http://localhost:4100' });
  const { username: taken } = await signedIn(owner, { username: uniqueUsername('bob_') });
  await owner.dispose();

  const { email, username: mine } = await signedIn(request);
  const response = await patch(request, '/api/profile', { username: taken.toUpperCase() });
  expect(response.status()).toBe(409);
  expect(await errorOf(response)).toMatchObject({ code: 'USERNAME_TAKEN', message: 'That username is taken.' });
  expect((await db.profile(email))?.username).toBe(mine);
});

test('P8 · AC-44 HTML in the bio is stored exactly as text', async ({ request }) => {
  const { email } = await signedIn(request);
  const bio = '<script>alert(1)</script>';
  await patch(request, '/api/profile', { bio });
  expect((await db.profile(email))?.bio).toBe(bio);
  expect((await getProfile(request)).bio).toBe(bio);
});

test('P9 · AC-44 the session shows the new username', async ({ request }) => {
  await signedIn(request);
  const renamed = uniqueUsername('new_');
  await patch(request, '/api/profile', { username: renamed });
  const session = (await (await request.get('/api/auth/session')).json()) as { user: { username: string } };
  expect(session.user.username).toBe(renamed);
});
