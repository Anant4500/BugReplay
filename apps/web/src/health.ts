import { healthResponseSchema, type HealthResponse } from '@bugreplay/shared';

const apiUrl = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${apiUrl}/health`, { signal: AbortSignal.timeout(5000) });
  // A 503 still carries a useful body: it says which service is down.
  if (!response.ok && response.status !== 503) throw new Error(`API returned ${response.status}`);
  return healthResponseSchema.parse(await response.json());
}
