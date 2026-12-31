import { defineConfig, devices } from '@playwright/test';

/**
 * The E2E tests (TC-3…): a real browser on the test website, 3100, which talks to the test API on 4100.
 * One file per module, in modules/auth/<module>/tests/. `npm test` starts both servers by itself.
 * The API and integration tests are in the backend: apps/backend/playwright.config.ts.
 */
export default defineConfig({
  testDir: './modules',
  testMatch: '**/tests/*.e2e.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 60_000, // argon2 makes sign-ups and sign-ins slow-ish on purpose
  use: { baseURL: 'http://localhost:3100', trace: 'retain-on-failure', screenshot: 'only-on-failure' },

  projects: [
    { name: 'e2e-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'e2e-firefox', use: { ...devices['Desktop Firefox'] } },
    {
      name: 'e2e-mobile',
      grep: /TC-3018|TC-3019/, // only the accessibility and screen-size checks run on a phone-sized screen
      use: { ...devices['Pixel 7'] },
    },
  ],

  webServer: [
    {
      command: 'npm run start:test',
      cwd: '../backend',
      url: 'http://localhost:4100/api/health',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run dev:test',
      url: 'http://localhost:3100',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
