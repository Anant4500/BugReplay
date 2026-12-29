import { sessionListSchema } from '@bugreplay/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from './api.ts';

export interface SessionFilters {
  /** Only recordings from the last days, or all of them. */
  days: number | null;
  search: string;
}

const DAY_MS = 24 * 60 * 60_000;

export function useSessions(projectId: string, { days, search }: SessionFilters) {
  return useInfiniteQuery({
    queryKey: ['projects', projectId, 'sessions', { days, search }],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data } = await api.get<unknown>(`/api/projects/${projectId}/sessions`, {
        params: {
          ...(days !== null && { from: new Date(Date.now() - days * DAY_MS).toISOString() }),
          ...(search && { search }),
          ...(pageParam && { cursor: pageParam }),
        },
      });
      return sessionListSchema.parse(data);
    },
    getNextPageParam: (page) => page.nextCursor,
  });
}

/** The time between the first and the last batch, such as "3 min 20 s". */
export function formatLength(startedAt: string, lastSeenAt: string): string {
  const seconds = Math.max(0, Math.round((Date.parse(lastSeenAt) - Date.parse(startedAt)) / 1000));
  if (seconds < 5) return 'Under 5 s';
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) return `${seconds} s`;
  return seconds % 60 === 0 ? `${minutes} min` : `${minutes} min ${seconds % 60} s`;
}

export const recordingKey = (id: string) => ['recordings', id];
