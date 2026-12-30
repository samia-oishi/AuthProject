import { expect, test } from '../helpers/fixtures';
import { SIGNIN_IDS } from '@/modules/signin/testids';
import { HEADER_IDS, PROFILE_PAGE_IDS } from '@/shared/testids';
import { db } from '../helpers/db';

/** F0001-US-2 — sign in, page guards, session safety and sign out (the browser side). */

// ── sign in ──

test('E5 · AC-52 sign in: wrong password, the verified banner, pre-fill, the header changes', async ({ page, verifiedUser }) => {
  // (c) the banner after verifying
  await page.goto('/signin?verified=1');
  await expect(page.getByTestId(SIGNIN_IDS.BANNER)).toContainText('Email verified');

  // (d) pre-filled email
  await page.goto(`/signin?email=${encodeURIComponent(verifiedUser.email)}`);
  await expect(page.getByTestId(SIGNIN_IDS.EMAIL)).toHaveValue(verifiedUser.email);

  // (a) wrong password: one message, password emptied
  await page.getByTestId(SIGNIN_IDS.PASSWORD).fill('wrong password!!');
  await page.getByTestId(SIGNIN_IDS.SUBMIT).click();
  await expect(page.getByTestId(SIGNIN_IDS.FORM_ERROR)).toHaveText('Invalid email or password.');
  await expect(page.getByTestId(SIGNIN_IDS.PASSWORD)).toHaveValue('');

  // (b) right password: Sign in and Register leave the header
  await page.getByTestId(SIGNIN_IDS.PASSWORD).fill(verifiedUser.password);
  await page.getByTestId(SIGNIN_IDS.SUBMIT).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByTestId(HEADER_IDS.SIGN_IN_LINK)).toHaveCount(0);
  await expect(page.getByTestId(HEADER_IDS.REGISTER_LINK)).toHaveCount(0);
});

// ── page guards ──

test('E6 · AC-54 /profile sends a visitor to sign in, and back again afterwards', async ({ page, verifiedUser }) => {
  await page.goto('/profile');
  await expect(page).toHaveURL('/signin?returnTo=%2Fprofile');
  await page.getByTestId(SIGNIN_IDS.EMAIL).fill(verifiedUser.email);
  await page.getByTestId(SIGNIN_IDS.PASSWORD).fill(verifiedUser.password);
  await page.getByTestId(SIGNIN_IDS.SUBMIT).click();
  await expect(page).toHaveURL('/profile');
  await expect(page.getByTestId(PROFILE_PAGE_IDS.SIGNED_IN_AS)).toContainText(verifiedUser.email);

  // The header's Profile button opens the page.
  await page.goto('/');
  await page.getByTestId(HEADER_IDS.PROFILE_LINK).click();
  await expect(page).toHaveURL('/profile');
});

test('E7 · AC-55 a signed-in user is sent away from the guest pages', async ({ signedInPage: page }) => {
  for (const path of ['/signin', '/signup']) {
    await page.goto(path);
    await expect(page, path).toHaveURL('/');
  }
});

// ── session safety ──

test('E13 · AC-57 an expired session: reloading /profile goes to sign in with a message', async ({ signedInPage: page, verifiedUser }) => {
  await db.expireSessions(verifiedUser.email); // as if 12 hours had passed
  await page.reload();
  await expect(page).toHaveURL('/signin?expired=1&returnTo=%2Fprofile');
  await expect(page.getByTestId(SIGNIN_IDS.BANNER)).toHaveText('Your session expired. Please sign in again.');
});

// ── sign out ──

test('E8 · AC-58 sign out, then Back shows nothing private', async ({ signedInPage: page }) => {
  await page.goto('/');
  await page.goto('/profile'); // history: … → / → /profile
  await page.getByTestId(HEADER_IDS.SIGN_OUT_BUTTON).click();
  await expect(page).toHaveURL('/signin?signedOut=1');
  await expect(page.getByTestId(SIGNIN_IDS.BANNER)).toContainText('You are signed out.');
  await expect(page.getByTestId(SIGNIN_IDS.EMAIL)).toHaveValue(''); // nothing left over from signing in
  await expect(page.getByTestId(SIGNIN_IDS.PASSWORD)).toHaveValue('');
  await expect(page.getByTestId(HEADER_IDS.SIGN_IN_LINK)).toBeVisible();

  // Sign-out REPLACED the /profile entry with /signin?signedOut=1, so Back skips the private page.
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(page.getByTestId(PROFILE_PAGE_IDS.SIGNED_IN_AS)).toBeHidden();
  await expect(page.getByTestId(HEADER_IDS.REGISTER_LINK)).toBeVisible();
});

test('E14 · AC-59 sign out in one tab; the other tab notices', async ({ signedInPage: tabA }) => {
  const tabB = await tabA.context().newPage();
  await tabB.goto('/profile');
  await expect(tabB.getByTestId(HEADER_IDS.SIGN_OUT_BUTTON)).toBeVisible();

  await tabA.bringToFront();
  await tabA.getByTestId(HEADER_IDS.SIGN_OUT_BUTTON).click();
  await expect(tabA).toHaveURL('/signin?signedOut=1');

  await tabB.bringToFront();
  await expect(tabB.getByTestId(HEADER_IDS.SIGN_IN_LINK)).toBeVisible();
  await expect(tabB.getByTestId(HEADER_IDS.REGISTER_LINK)).toBeVisible();
  await expect(tabB.getByTestId(PROFILE_PAGE_IDS.SIGNED_IN_AS)).toBeHidden();
});
