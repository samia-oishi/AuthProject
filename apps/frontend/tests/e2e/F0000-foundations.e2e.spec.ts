import { expect, test } from '@playwright/test';
import { ERROR_PAGE_IDS, FOOTER_IDS, HEADER_IDS, HOME_IDS } from '@/shared/testids';

/** F0001-US-1 foundations — the header and footer, and the error pages. */

test('E1 · AC-45 a visitor sees the logo, Sign in, Register and the footer', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId(HEADER_IDS.LOGO)).toBeVisible();
  await expect(page.getByTestId(HEADER_IDS.SIGN_IN_LINK)).toBeVisible();
  await expect(page.getByTestId(HEADER_IDS.REGISTER_LINK)).toBeVisible();
  await expect(page.getByTestId(HEADER_IDS.SIGN_OUT_BUTTON)).toHaveCount(0); // nothing for signed-in users
  await expect(page.getByTestId(FOOTER_IDS.ROOT)).toBeVisible();
});

test('E15 · AC-46 the API is down: a friendly message, and a Try again page', async ({ page }) => {
  // Pretend the backend is broken: every /api call gets a 503 HTML page (like a dead proxy would give).
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, contentType: 'text/html', body: '<h1>Bad gateway</h1>' }));
  await page.goto('/');
  await expect(page.getByTestId(HOME_IDS.API_ERROR)).toContainText('Something went wrong on our side');

  await page.goto('/service-unavailable');
  await expect(page.getByTestId(ERROR_PAGE_IDS.SERVICE_UNAVAILABLE)).toBeVisible();
  await expect(page.getByTestId(ERROR_PAGE_IDS.TRY_AGAIN)).toBeEnabled();
});

test('E18 · AC-47 an unknown URL shows "Page not found" with a link home', async ({ page }) => {
  const response = await page.goto('/this-page-does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.getByTestId(ERROR_PAGE_IDS.NOT_FOUND)).toBeVisible();
  await page.getByRole('link', { name: 'Go home' }).click();
  await expect(page).toHaveURL('/');
});
