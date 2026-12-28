import { QueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

/** Repeats only problems that may pass, such as a lost connection. A 404 stays a 404. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failures, error) => {
          const status = isAxiosError(error) ? error.response?.status : undefined;
          return failures < 2 && isAxiosError(error) && (status === undefined || status >= 500);
        },
      },
    },
  });
}
