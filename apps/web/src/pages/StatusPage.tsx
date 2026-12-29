import type { HealthResponse } from '@bugreplay/shared';
import { useQuery } from '@tanstack/react-query';
import { Logo } from '../components/Logo.tsx';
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
    <main className="max-w-xl px-5 py-7 sm:px-12">
      <Logo />
      <h1 className="mt-14 text-3xl font-semibold tracking-tight">Status</h1>
      <p role="status" className="mt-2 text-soft">
        {headline(data, isError)}
      </p>
      {isError && (
        <p className="mt-4 text-sm text-soft">
          Check that <code className="font-mono">npm run dev</code> is still running.
        </p>
      )}
      {data && !isError && (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {services.map(({ key, label }) => {
            const up = data.checks[key] === 'up';
            return (
              <li key={key} className="flex justify-between py-3">
                <span>{label}</span>
                <span className={up ? 'text-good' : 'font-medium text-danger'}>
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
