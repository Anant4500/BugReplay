import type { HealthResponse } from '@bugreplay/shared';
import { useQuery } from '@tanstack/react-query';
import { fetchHealth } from '../lib/health.ts';

const services = [
  { key: 'database', label: 'PostgreSQL' },
  { key: 'redis', label: 'Redis' },
  { key: 'storage', label: 'S3 storage' },
] as const satisfies { key: keyof HealthResponse['checks']; label: string }[];

function headline(health: HealthResponse | undefined, failed: boolean): string {
  if (failed) return 'Cannot reach the API';
  if (!health) return 'Checking services…';
  return health.status === 'ok' ? 'All services are running' : 'Some services are down';
}

export function StatusPage() {
  const { data, isError } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    refetchInterval: 5000,
    retry: false,
  });

  return (
    <main className="mx-auto min-h-screen max-w-md px-6 py-16 text-slate-900">
      <h1 className="text-2xl font-semibold">BugReplay</h1>
      <p role="status" className="mt-2 text-slate-600">
        {headline(data, isError)}
      </p>
      {isError && (
        <p className="mt-4 text-sm text-slate-600">
          Check that <code className="font-mono">npm run dev</code> is still running.
        </p>
      )}
      {data && !isError && (
        <ul className="mt-6 divide-y divide-slate-200 border-y border-slate-200">
          {services.map(({ key, label }) => {
            const up = data.checks[key] === 'up';
            return (
              <li key={key} className="flex justify-between py-3">
                <span>{label}</span>
                <span className={up ? 'text-emerald-700' : 'font-medium text-red-700'}>
                  {up ? 'Running' : 'Down'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
