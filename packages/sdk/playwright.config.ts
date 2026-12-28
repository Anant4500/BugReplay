import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: 4,
  reporter: process.env.CI ? 'github' : 'list',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:5199' },
  webServer: {
    command: 'vite --config playground/vite.config.ts',
    url: 'http://localhost:5199',
    reuseExistingServer: !process.env.CI,
  },
});
