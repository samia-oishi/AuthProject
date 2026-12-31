import { defineConfig, devices } from '@playwright/test';

/**
 * Three kinds of tests, each against its own server (so they never touch your dev data):
 *   api          → Express directly, on 4100 (test database, rate limits × 100)
 *   rate-limits  → Express on 4101 (same test database, REAL limits)
 *   e2e-…        → a real browser on the test website, 3100 (which talks to 4100)
 * `npx playwright test` starts all three servers by itself (webServer below).
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 60_000, // argon2 makes sign-ups and sign-ins slow-ish on purpose
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },

  projects: [
    { name: 'api', testDir: './tests/api', use: { baseURL: 'http://localhost:4100' } },
    { name: 'rate-limits', testDir: './tests/rate-limits', use: { baseURL: 'http://localhost:4101' } },
    {
      name: 'e2e-chromium',
      testDir: './tests/e2e',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:3100' },
    },
    {
      name: 'e2e-firefox',
      testDir: './tests/e2e',
      use: { ...devices['Desktop Firefox'], baseURL: 'http://localhost:3100' },
    },
    {
      name: 'e2e-mobile',
      testDir: './tests/e2e',
      testMatch: /quality\.e2e\.spec\.ts/, // only the layout checks run on a phone-sized screen
      use: { ...devices['Pixel 7'], baseURL: 'http://localhost:3100' },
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
      command: 'npm run start:test:limits',
      cwd: '../backend',
      url: 'http://localhost:4101/api/health',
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
