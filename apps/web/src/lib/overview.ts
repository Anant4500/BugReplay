import { overviewSchema } from '@bugreplay/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.ts';

/** The sidebar uses it too, so it is asked for again only after a minute. */
export function useOverview(projectId: string) {
  return useQuery({
    queryKey: ['projects', projectId, 'overview'],
    queryFn: async () => {
      const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
      const path = `/api/projects/${encodeURIComponent(projectId)}/overview`;
      const { data } = await api.get<unknown>(path, { params: { timeZone } });
      return overviewSchema.parse(data);
    },
    staleTime: 60_000,
  });
}
