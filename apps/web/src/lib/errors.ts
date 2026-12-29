import {
  errorDetailSchema,
  errorListSchema,
  type ErrorDetail,
  type ErrorStatus,
  type ErrorSummary,
} from '@bugreplay/shared';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';

const errorKey = (id: string) => ['errors', id];
const pathOf = (id: string) => `/api/errors/${encodeURIComponent(id)}`;

export const statusLabels: Record<ErrorStatus, string> = {
  open: 'Open',
  resolved: 'Resolved',
  ignored: 'Ignored',
};

export function useErrors(projectId: string, status: ErrorStatus | null) {
  return useInfiniteQuery({
    queryKey: ['projects', projectId, 'errors', status],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data } = await api.get<unknown>(`/api/projects/${projectId}/errors`, {
        params: { ...(status && { status }), ...(pageParam && { cursor: pageParam }) },
      });
      return errorListSchema.parse(data);
    },
    getNextPageParam: (page) => page.nextCursor,
  });
}

export function useError(id: string) {
  return useQuery({
    queryKey: errorKey(id),
    queryFn: async () => errorDetailSchema.parse((await api.get<unknown>(pathOf(id))).data),
  });
}

export function useSetErrorStatus() {
  const queryClient = useQueryClient();
  return async (id: string, status: ErrorStatus): Promise<ErrorDetail> => {
    const { data } = await api.patch<unknown>(pathOf(id), { status });
    const error = errorDetailSchema.parse(data);
    queryClient.setQueryData(errorKey(id), error);
    // The error moves to another list.
    await queryClient.invalidateQueries({ queryKey: ['projects', error.projectId, 'errors'] });
    return error;
  };
}

/** Open, and seen for the first time in the last 24 hours, like the number on the overview. */
export const isNewError = ({ status, firstSeenAt }: ErrorSummary): boolean =>
  status === 'open' && Date.now() - Date.parse(firstSeenAt) < 24 * 60 * 60_000;

export const formatCount = (count: number, one: string, many: string): string =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;
