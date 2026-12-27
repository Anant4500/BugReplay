import { execSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';
import { adminDatabaseUrl, integrationEnv } from './integration-env.ts';

/** Creates the test database if needed and applies the same migrations as production. */
export default async function setup() {
  const client = new pg.Client({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = 'bugreplay_test'",
    );
    if (rowCount === 0) await client.query('CREATE DATABASE bugreplay_test');
  } finally {
    await client.end();
  }

  execSync('npm run migrate:deploy', {
    cwd: path.join(import.meta.dirname, '../packages/db'),
    env: { ...process.env, ...integrationEnv },
    stdio: 'pipe',
  });
}
