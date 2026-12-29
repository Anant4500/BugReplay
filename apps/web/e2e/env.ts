import { integrationEnv } from '../../../tests/integration-env.ts';

// Own ports, bucket and Redis database, so these tests can run next to `npm run dev`.
export const dashboardUrl = 'http://localhost:5183';
export const apiUrl = 'http://localhost:4010';
export const shopUrl = 'http://localhost:5189';
export const demoShopUrl = 'http://localhost:5184';

export const e2eEnv = {
  ...integrationEnv,
  S3_BUCKET: 'bugreplay-e2e',
  REDIS_URL: `${integrationEnv.REDIS_URL}/1`,
  WEB_ORIGIN: dashboardUrl,
  API_HOST: 'localhost',
  API_PORT: '4010',
  VITE_API_URL: apiUrl,
  DEMO_PROJECT_KEY: 'pk_e2e_demo',
  VITE_DEMO_SHOP_URL: demoShopUrl,
};
