import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

// Run with: npm run load -- 200 30, for 200 batches per second during 30 seconds.
// Needs `npm run live:local`. It talks to the API directly, because the web server would rightly count all
// requests of one computer as one visitor.
const [rate = '100', seconds = '30'] = process.argv.slice(2);
const here = import.meta.dirname;
const work = mkdtempSync(path.join(tmpdir(), 'bugreplay-load-'));
const runId = randomUUID();
const PROJECTS = 100;

const sql = (query: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'bugreplay-local-postgres-1',
      'psql',
      '-U',
      'bugreplay',
      '-d',
      'bugreplay',
      '-qtA',
    ],
    { input: query, encoding: 'utf8' },
  ).trim();

interface Trend {
  med: number;
  'p(95)': number;
  'p(99)': number;
  max: number;
}
interface Summary {
  metrics: {
    http_reqs: { count: number; rate: number };
    http_req_duration: Trend;
    checks: { passes: number; fails: number };
    dropped_iterations?: { count: number };
    sent_bytes: { count: number };
  };
}

try {
  const keys = Array.from({ length: PROJECTS }, (_, i) => `pk_load_${runId}_${i}`);
  sql(
    `INSERT INTO projects (id, name, public_key, allowed_origins) VALUES ${keys
      .map((key) => `(gen_random_uuid(), 'load ${runId}', '${key}', '{https://load.test}')`)
      .join(',')};`,
  );
  writeFileSync(path.join(work, 'keys.json'), JSON.stringify(keys));
  for (const name of ['page', 'moves']) {
    // The id comes first and is written by k6, so this part starts after the opening bracket.
    const rest = readFileSync(path.join(here, `batches/${name}.json`), 'utf8')
      .trim()
      .slice(1);
    writeFileSync(path.join(work, `${name}.gz`), gzipSync(rest));
  }
  const result = spawnSync(
    'docker',
    [
      ...['run', '--rm', '--network', 'bugreplay-local_default'],
      ...['-v', `${work}:/work`, '-v', `${here}:/scripts:ro`],
      ...['-e', `RATE=${rate}`, '-e', `SECONDS=${seconds}`],
      ...['grafana/k6:latest', 'run', '--quiet', '--summary-export=/work/summary.json'],
      '/scripts/ingest.js',
    ],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) throw new Error(result.stderr.slice(-2000));

  const { metrics } = JSON.parse(readFileSync(path.join(work, 'summary.json'), 'utf8')) as Summary;
  const { med, max } = metrics.http_req_duration;
  const saved = sql(
    `SELECT count(*) FROM chunks c JOIN sessions s ON s.id = c.session_id JOIN projects p ON p.id = s.project_id WHERE p.name = 'load ${runId}';`,
  );
  console.log(
    [
      `asked for ${rate}/s, reached ${metrics.http_reqs.rate.toFixed(0)}/s`,
      `accepted ${metrics.checks.passes}, refused ${metrics.checks.fails}`,
      `in the database ${saved}`,
      `not even started ${metrics.dropped_iterations?.count ?? 0}`,
      `median ${med.toFixed(1)} ms`,
      `p95 ${metrics.http_req_duration['p(95)'].toFixed(1)} ms`,
      `p99 ${metrics.http_req_duration['p(99)'].toFixed(1)} ms`,
      `slowest ${max.toFixed(0)} ms`,
      `${(metrics.sent_bytes.count / metrics.http_reqs.count / 1024).toFixed(1)} KB per batch`,
    ].join(' | '),
  );
} finally {
  // The worker then removes the projects with all their files, like any deleted project.
  sql(`UPDATE projects SET deleted_at = now() WHERE name = 'load ${runId}';`);
  rmSync(work, { recursive: true, force: true });
}
