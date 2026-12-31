import { expect, test, type Page } from '@playwright/test';
import { deleteTestRows } from '@repo/test-utils/db';
import { waitForCode } from '@repo/test-utils/mailpit';
import { STRONG_PASSWORD, uniqueEmail, uniqueUsername } from '@repo/test-utils/test-data';
import { ERROR_PAGE_IDS, FOOTER_IDS, HEADER_IDS, HOME_IDS } from '@/shared/utils/testids';
import { OTP_IDS, SIGNUP_IDS } from '../utils/testids';

/** F0001-US-1 — A visitor can sign up. E2E tests: a real browser on the test website. */

test.afterAll(deleteTestRows);

/** Fills and sends the sign-up form; waits for the code dialog; returns the emailed code. */
async function startSignUp(page: Page, email: string) {
  await page.goto('/signup');
  const since = new Date();
  await fillAndSend(page, email);
  return waitForCode(email, { since });
}

/** Fills and sends the form on the current page, and waits for the code dialog. */
async function fillAndSend(page: Page, email: string) {
  await page.getByTestId(SIGNUP_IDS.EMAIL).fill(email);
  await page.getByTestId(SIGNUP_IDS.PASSWORD).fill(STRONG_PASSWORD);
  await page.getByTestId(SIGNUP_IDS.CONFIRM_PASSWORD).fill(STRONG_PASSWORD);
  await page.getByTestId(SIGNUP_IDS.USERNAME).fill(uniqueUsername('e2e_'));
  await page.getByTestId(SIGNUP_IDS.BIO).fill('Hello!');
  await page.getByTestId(SIGNUP_IDS.SUBMIT).click();
  await expect(page.getByTestId(OTP_IDS.DIALOG)).toBeVisible();
}

const wrongCode = (code: string) => (code === '000000' ? '111111' : '000000');

// ── the happy path ──

test('F0001-TC-3001 (F0001-AC-49): Sign up: a visitor signs up, types the emailed code and lands on the sign-in page', async ({ page }) => {
  const email = uniqueEmail('e2e');
  const code = await startSignUp(page, email);
  await expect(page.getByTestId(OTP_IDS.SENT_TO)).toContainText(email);
  await page.getByTestId(OTP_IDS.CODE).fill(code); // 6 digits → sent by itself
  await expect(page).toHaveURL(/\/signin\?verified=1/); // the banner there is checked by TC-3010

  // The dialog is really gone: the page can be clicked, and /signup starts fresh.
  await page.getByTestId(HEADER_IDS.REGISTER_LINK).click();
  await expect(page).toHaveURL('/signup');
  await expect(page.getByTestId(SIGNUP_IDS.SUBMIT)).toBeVisible();
  await expect(page.getByTestId(OTP_IDS.DIALOG)).toBeHidden();
  await expect(page.getByTestId(SIGNUP_IDS.PASSWORD)).toHaveValue('');
});

// ── the other cases ──

test('F0001-TC-3002 (F0001-AC-45): Home page: a visitor sees the logo, Sign in, Register and the footer', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId(HEADER_IDS.LOGO)).toBeVisible();
  await expect(page.getByTestId(HEADER_IDS.SIGN_IN_LINK)).toBeVisible();
  await expect(page.getByTestId(HEADER_IDS.REGISTER_LINK)).toBeVisible();
  await expect(page.getByTestId(HEADER_IDS.SIGN_OUT_BUTTON)).toHaveCount(0); // nothing for signed-in users
  await expect(page.getByTestId(FOOTER_IDS.ROOT)).toBeVisible();
});

test('F0001-TC-3003 (F0001-AC-46): API down: a friendly message, and a Try again page', async ({ page }) => {
  // Pretend the backend is broken: every /api call gets a 503 HTML page (like a dead proxy would give).
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, contentType: 'text/html', body: '<h1>Bad gateway</h1>' }));
  await page.goto('/');
  await expect(page.getByTestId(HOME_IDS.API_ERROR)).toContainText('Something went wrong on our side');

  await page.goto('/service-unavailable');
  await expect(page.getByTestId(ERROR_PAGE_IDS.SERVICE_UNAVAILABLE)).toBeVisible();
  await expect(page.getByTestId(ERROR_PAGE_IDS.TRY_AGAIN)).toBeEnabled();
});

test('F0001-TC-3004 (F0001-AC-47): Unknown URL: "Page not found" with a link home', async ({ page }) => {
  const response = await page.goto('/this-page-does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.getByTestId(ERROR_PAGE_IDS.NOT_FOUND)).toBeVisible();
  await page.getByRole('link', { name: 'Go home' }).click();
  await expect(page).toHaveURL('/');
});

test('F0001-TC-3005 (F0001-AC-50): Code dialog: a wrong code, Esc and "Wrong email? Go back"', async ({ page }) => {
  const email = uniqueEmail('e2e');
  const code = await startSignUp(page, email);

  // (a) wrong code: a countdown of tries, the box is emptied and focused
  await page.getByTestId(OTP_IDS.CODE).fill(wrongCode(code));
  await expect(page.getByTestId(OTP_IDS.ERROR)).toHaveText('Wrong code. 4 attempts left.');
  await expect(page.getByTestId(OTP_IDS.CODE)).toHaveValue('');
  await expect(page.getByTestId(OTP_IDS.CODE)).toBeFocused();

  // (c) Esc asks first
  await page.keyboard.press('Escape');
  await expect(page.getByTestId(OTP_IDS.LEAVE_CONFIRM)).toBeVisible();
  await page.keyboard.press('Escape'); // more Esc presses must not make the dialog disappear
  await page.keyboard.press('Escape');
  await page.getByTestId(OTP_IDS.LEAVE_NO).click();
  await expect(page.getByTestId(OTP_IDS.DIALOG)).toBeVisible();

  // (b) "Wrong email? Go back" closes the dialog and puts the cursor in the email field
  await page.getByTestId(OTP_IDS.WRONG_EMAIL).click();
  await expect(page.getByTestId(OTP_IDS.DIALOG)).toBeHidden();
  await expect(page.getByTestId(SIGNUP_IDS.EMAIL)).toBeFocused();
});

test('F0001-TC-3006 (F0001-AC-50): Code dialog: leaving with the Back button does not block the next page', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId(HEADER_IDS.REGISTER_LINK).click();
  await expect(page).toHaveURL('/signup');
  await fillAndSend(page, uniqueEmail('e2e'));
  await page.goBack();
  await expect(page).toHaveURL('/');
  await page.getByTestId(HEADER_IDS.REGISTER_LINK).click(); // works only if the dialog no longer covers the page
  await expect(page).toHaveURL('/signup');
  await expect(page.getByTestId(OTP_IDS.DIALOG)).toBeVisible(); // still waiting for the code
});

test('F0001-TC-3007 (F0001-AC-51): Code dialog: after a refresh, "Continue verifying" reopens it', async ({ page }) => {
  const email = uniqueEmail('e2e');
  const code = await startSignUp(page, email);
  await page.reload();
  await expect(page.getByTestId(SIGNUP_IDS.CONTINUE_VERIFYING)).toContainText(email);
  await page.getByRole('button', { name: 'Continue verifying' }).click();
  await page.getByTestId(OTP_IDS.CODE).fill(code);
  await expect(page).toHaveURL(/\/signin\?verified=1/);
});
