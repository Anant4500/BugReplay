import { defineConfig } from 'vitest/config';
import { integrationEnv } from './tests/integration-env.ts';

const integrationTests = '{apps,packages}/**/*.integration.test.ts';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['{apps,packages}/**/*.test.ts'],
          exclude: ['**/node_modules/**', integrationTests],
        },
      },
      {
        test: { name: 'web', environment: 'jsdom', include: ['apps/web/src/**/*.test.tsx'] },
      },
      {
        test: {
          name: 'integration',
          include: [integrationTests],
          env: integrationEnv,
          globalSetup: './tests/integration-setup.ts',
        },
      },
    ],
  },
});
