import { defineConfig } from '@playwright/test';
import { config } from 'dotenv';

/**
 * The backend tests: one file per module, in modules/auth/<story>/tests/. Two types in each file:
 *   API tests (TC-1…)          send real requests to Express on 4100, and to 4101 for the REAL rate limits
 *   integration tests (TC-2…)  call the services directly, inside this test process
 * Both use the test database. Playwright starts the two servers by itself (webServer below).
 */

// The integration tests load the backend's own code, so this process needs the test settings too.
config({ path: '.env.test', override: true, quiet: true });
if (!process.env.DATABASE_URL?.endsWith('_test')) {
  throw new Error('The tests write and delete rows. DATABASE_URL in apps/backend/.env.test must be the test database.');
}

export default defineConfig({
  testDir: './src/modules',
  testMatch: '**/tests/*.spec.ts',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  timeout: 60_000, // argon2 makes sign-ups and sign-ins slow-ish on purpose
  use: { baseURL: 'http://localhost:4100' },

  webServer: [
    {
      command: 'npm run start:test',
      url: 'http://localhost:4100/api/health',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run start:test:limits',
      url: 'http://localhost:4101/api/health',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
