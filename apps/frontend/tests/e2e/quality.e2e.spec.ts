import AxeBuilder from '@axe-core/playwright';
import { expect, signInThroughForm, test } from '../helpers/fixtures';
import { OTP_IDS, SIGNUP_IDS } from '@/modules/signup/testids';
import { STRONG_PASSWORD, uniqueEmail, uniqueUsername } from '../helpers/test-data';

/** Cross-cutting quality: AC-71 (accessibility) and AC-72 (a 375 px screen). */

async function expectNoSeriousA11yProblems(page: import('@playwright/test').Page, name: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help}`), name).toEqual([]);
}

test('E16 · AC-71 no serious accessibility problems; focus goes to the first error', async ({ page, verifiedUser, browser }) => {
  for (const path of ['/', '/signin', '/signup']) {
    await page.goto(path);
    await page.locator('main').waitFor();
    await expectNoSeriousA11yProblems(page, path);
  }

  // Keyboard only: send an empty sign-up form → the cursor jumps to the first error
  await page.goto('/signup');
  await expect(page.getByTestId(SIGNUP_IDS.SUBMIT)).toBeEnabled(); // the form is ready (hydrated)
  await page.getByTestId(SIGNUP_IDS.SUBMIT).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(SIGNUP_IDS.EMAIL)).toBeFocused();
  await expect(page.getByTestId(SIGNUP_IDS.EMAIL)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId(SIGNUP_IDS.EMAIL)).toHaveAttribute('aria-describedby', /.+/);

  const context = await browser.newContext();
  const signedIn = await context.newPage();
  await signInThroughForm(signedIn, verifiedUser.email, verifiedUser.password, '/profile');
  await expectNoSeriousA11yProblems(signedIn, '/profile');
  await context.close();
});

test('E17 · AC-72 every page fits a 375 px screen', async ({ signedInPage: page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const fits = async (name: string) => {
    const tooWide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(tooWide, `${name} scrolls sideways`).toBe(false);
  };
  await page.goto('/profile');
  await fits('/profile');
  await page.goto('/');
  await fits('/');

  const visitor = await page.context().browser()!.newContext({ viewport: { width: 375, height: 812 } });
  const anon = await visitor.newPage();
  for (const path of ['/signin', '/signup', '/nope', '/service-unavailable']) {
    await anon.goto(`http://localhost:3100${path}`);
    expect(await anon.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), path).toBe(false);
  }

  // The code dialog too: nothing inside it may be cut off.
  await anon.goto('http://localhost:3100/signup');
  await anon.getByTestId(SIGNUP_IDS.EMAIL).fill(uniqueEmail('e2e'));
  await anon.getByTestId(SIGNUP_IDS.PASSWORD).fill(STRONG_PASSWORD);
  await anon.getByTestId(SIGNUP_IDS.CONFIRM_PASSWORD).fill(STRONG_PASSWORD);
  await anon.getByTestId(SIGNUP_IDS.USERNAME).fill(uniqueUsername('e2e_'));
  await anon.getByTestId(SIGNUP_IDS.SUBMIT).click();
  const dialog = anon.getByTestId(OTP_IDS.DIALOG);
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth > el.clientWidth), 'the code dialog scrolls sideways').toBe(false);
  await visitor.close();
});
