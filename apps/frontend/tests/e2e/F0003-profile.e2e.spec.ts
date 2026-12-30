import { expect, signInThroughForm, test } from '../helpers/fixtures';
import { SIGNIN_IDS } from '@/modules/signin/testids';
import { PROFILE_IDS } from '@/modules/profile/testids';
import { HEADER_IDS } from '@/shared/testids';
import { signUpAndVerify } from '../helpers/api-client';
import { db } from '../helpers/db';
import { STRONG_PASSWORD, uniqueEmail, uniqueUsername } from '../helpers/test-data';

/** F0001-US-3 — view and edit the profile (the browser side). */

// ── view ──

test('E9 · AC-60 the profile from sign-up shows; HTML in the bio stays text', async ({ page, api }) => {
  let dialogs = 0;
  page.on('dialog', async (dialog) => {
    dialogs++; // a <script> in the bio must NEVER run
    await dialog.dismiss();
  });
  const email = uniqueEmail('e2e');
  const username = uniqueUsername('e2e_');
  await signUpAndVerify(api, email, STRONG_PASSWORD, { username, bio: '<script>alert(1)</script>' });
  await signInThroughForm(page, email, STRONG_PASSWORD, '/profile');

  await expect(page.getByTestId(PROFILE_IDS.USERNAME_VALUE)).toHaveText(`@${username}`);
  await expect(page.getByTestId(PROFILE_IDS.BIO_VALUE)).toHaveText('<script>alert(1)</script>');
  expect(dialogs).toBe(0);
});

// ── edit ──

test('E10 · AC-61 change only the bio, reload; a taken username shows under the field', async ({ signedInPage: page, api }) => {
  const before = { username: await page.getByTestId(PROFILE_IDS.USERNAME_VALUE).textContent() };

  await page.getByTestId(PROFILE_IDS.EDIT).click();
  await expect(page.getByTestId(PROFILE_IDS.SAVE)).toBeDisabled(); // nothing changed yet
  await page.getByTestId(PROFILE_IDS.BIO).fill('A brand new bio');
  await page.getByTestId(PROFILE_IDS.SAVE).click();
  await expect(page.getByTestId(PROFILE_IDS.BIO_VALUE)).toHaveText('A brand new bio');

  await page.reload();
  await expect(page.getByTestId(PROFILE_IDS.BIO_VALUE)).toHaveText('A brand new bio');
  await expect(page.getByTestId(PROFILE_IDS.USERNAME_VALUE)).toHaveText(before.username!);

  // Someone else owns a username; this user tries it.
  const taken = uniqueUsername('taken_');
  await signUpAndVerify(api, uniqueEmail('e2e'), STRONG_PASSWORD, { username: taken });
  await page.getByTestId(PROFILE_IDS.EDIT).click();
  await page.getByTestId(PROFILE_IDS.USERNAME).fill(taken);
  await page.getByTestId(PROFILE_IDS.SAVE).click();
  await expect(page.getByText('That username is taken.')).toBeVisible();
});

// ── who is looking ──

test('E20 · AC-57 the session ended, then a click on Profile: sign in again, with the message', async ({ signedInPage: page, verifiedUser }) => {
  await page.goto('/');
  await expect(page.getByTestId(HEADER_IDS.PROFILE_LINK)).toBeVisible();
  await db.expireSessions(verifiedUser.email);
  await page.getByTestId(HEADER_IDS.PROFILE_LINK).click(); // a click, not a page load
  await expect(page).toHaveURL('/signin?expired=1&returnTo=%2Fprofile');
  await expect(page.getByTestId(SIGNIN_IDS.BANNER)).toHaveText('Your session expired. Please sign in again.');
});

test('E21 · AC-58 the next person on this browser starts fresh, even if an edit form was left open', async ({ signedInPage: page, api }) => {
  await page.getByTestId(PROFILE_IDS.EDIT).click();
  await page.getByTestId(PROFILE_IDS.BIO).fill('A half-written bio');
  await page.getByTestId(HEADER_IDS.SIGN_OUT_BUTTON).click();
  await expect(page).toHaveURL('/signin?signedOut=1');

  const email = uniqueEmail('e2e');
  const username = uniqueUsername('next_');
  await signUpAndVerify(api, email, STRONG_PASSWORD, { username });
  await page.getByTestId(SIGNIN_IDS.EMAIL).fill(email); // no page load in between: Next.js still remembers /profile
  await page.getByTestId(SIGNIN_IDS.PASSWORD).fill(STRONG_PASSWORD);
  await page.getByTestId(SIGNIN_IDS.SUBMIT).click();
  await page.getByTestId(HEADER_IDS.PROFILE_LINK).click();
  await expect(page.getByTestId(PROFILE_IDS.USERNAME_VALUE)).toHaveText(`@${username}`);
  await expect(page.getByTestId(PROFILE_IDS.FORM)).toBeHidden();
});
