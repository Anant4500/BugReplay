import { defineConfig, devices } from '@playwright/test';

/**
 * Checks an installation that is already running, by default the one of `npm run live:local`:
 *   SITE_URL=https://bugreplay.example.com npm run live:check
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: 'live.check.ts',
  outputDir: './test-results',
  workers: 1,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.SITE_URL ?? 'http://bugreplay.localhost:8080',
  },
});
