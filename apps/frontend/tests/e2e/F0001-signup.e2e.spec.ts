import { expect, test, type Page } from '@playwright/test';
import { OTP_IDS, SIGNUP_IDS } from '@/modules/signup/testids';
import { HEADER_IDS } from '@/shared/testids';
import { waitForCode } from '../helpers/mailpit';
import { STRONG_PASSWORD, uniqueEmail, uniqueUsername } from '../helpers/test-data';

/** F0001-US-1 sign up — signing up and verifying (the browser side). */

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

test('E2 · AC-49 sign up with a profile, type the code, land on /signin?verified=1', async ({ page }) => {
  const email = uniqueEmail('e2e');
  const code = await startSignUp(page, email);
  await expect(page.getByTestId(OTP_IDS.SENT_TO)).toContainText(email);
  await page.getByTestId(OTP_IDS.CODE).fill(code); // 6 digits → sent by itself
  await expect(page).toHaveURL(/\/signin\?verified=1/); // the banner there is checked by E5 (F0001-US-2)

  // The dialog is really gone: the page can be clicked, and /signup starts fresh.
  await page.getByTestId(HEADER_IDS.REGISTER_LINK).click();
  await expect(page).toHaveURL('/signup');
  await expect(page.getByTestId(SIGNUP_IDS.SUBMIT)).toBeVisible();
  await expect(page.getByTestId(OTP_IDS.DIALOG)).toBeHidden();
  await expect(page.getByTestId(SIGNUP_IDS.PASSWORD)).toHaveValue('');
});

test('E3 · AC-50 the code dialog: wrong code, Esc, wrong email', async ({ page }) => {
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

test('E19 · AC-50 leaving the page with Back while the dialog is open does not block the next page', async ({ page }) => {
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

test('E4 · AC-51 after a refresh, "Continue verifying" reopens the dialog', async ({ page }) => {
  const email = uniqueEmail('e2e');
  const code = await startSignUp(page, email);
  await page.reload();
  await expect(page.getByTestId(SIGNUP_IDS.CONTINUE_VERIFYING)).toContainText(email);
  await page.getByRole('button', { name: 'Continue verifying' }).click();
  await page.getByTestId(OTP_IDS.CODE).fill(code);
  await expect(page).toHaveURL(/\/signin\?verified=1/);
});
