import { defineConfig, devices } from '@playwright/test';
import { dashboardUrl, e2eEnv } from './e2e/env.ts';

const reuseExistingServer = !process.env.CI;

/** The whole product in a real browser. Needs `npm run services:up`. */
export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts',
  outputDir: './test-results',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: 3,
  reporter: process.env.CI ? 'github' : 'list',
  use: { ...devices['Desktop Chrome'], baseURL: dashboardUrl },
  webServer: [
    { command: 'tsx src/index.ts', cwd: '../api', env: e2eEnv, port: 4010, reuseExistingServer },
    // The worker opens no port, so its first message says that it is ready.
    {
      command: 'tsx src/index.ts',
      cwd: '../worker',
      env: e2eEnv,
      wait: { stdout: /Worker ready/ },
    },
    {
      // The production build, as users get it. Always built again, so it is never an old one.
      command: 'vite build --outDir dist-e2e && vite preview --outDir dist-e2e --port 5183',
      env: e2eEnv,
      port: 5183,
    },
    {
      command: 'vite build --outDir dist-e2e && vite preview --outDir dist-e2e --port 5184',
      cwd: '../demo-shop',
      env: e2eEnv,
      port: 5184,
    },
    {
      command: 'vite --config playground/vite.config.ts --port 5189 --bypass-lock',
      cwd: '../../packages/sdk',
      port: 5189,
      reuseExistingServer,
    },
  ],
});
