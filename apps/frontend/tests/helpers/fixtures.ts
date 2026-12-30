import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';
import { SIGNIN_IDS } from '@/modules/signin/testids';
import { signUpAndVerify } from './api-client';
import { STRONG_PASSWORD, uniqueEmail } from './test-data';

/**
 * Ready-made pieces for tests ("fixtures"). A test asks for one by name:
 *   test('…', async ({ verifiedUser, signedInPage }) => { … })
 * and Playwright builds it before the test and cleans it up after.
 */
type Fixtures = {
  /** A new account, created through the API (backend on 4100). */
  verifiedUser: { email: string; password: string };
  /** A browser page already signed in as verifiedUser, sitting on /profile. */
  signedInPage: Page;
  /** A second API "browser" talking to Express directly. */
  api: APIRequestContext;
};

export const test = base.extend<Fixtures>({
  // Every browser test also fails if any of its tabs throws an error of its own (a crash, or React's
  // "Hydration failed"), even when everything on the screen looks fine.
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.context().on('weberror', (webError) => errors.push(webError.error().message));
    await use(page);
    expect(errors, 'errors thrown by the page').toEqual([]);
  },
  api: async ({ playwright }, use) => {
    const api = await playwright.request.newContext({ baseURL: 'http://localhost:4100' });
    await use(api);
    await api.dispose();
  },
  verifiedUser: async ({ api }, use) => {
    const user = { email: uniqueEmail('e2e'), password: STRONG_PASSWORD };
    await signUpAndVerify(api, user.email, user.password);
    await use(user);
  },
  signedInPage: async ({ page, verifiedUser }, use) => {
    await signInThroughForm(page, verifiedUser.email, verifiedUser.password, '/profile');
    await use(page);
  },
});

/** Signs in with the real /signin form and waits until we land on `returnTo`. */
export async function signInThroughForm(page: Page, email: string, password: string, returnTo = '/') {
  await page.goto(`/signin?returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByTestId(SIGNIN_IDS.EMAIL).fill(email);
  await page.getByTestId(SIGNIN_IDS.PASSWORD).fill(password);
  await page.getByTestId(SIGNIN_IDS.SUBMIT).click();
  await expect(page).toHaveURL(returnTo);
}

export { expect };
