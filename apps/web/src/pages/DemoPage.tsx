import { newShareSchema } from '@bugreplay/shared';
import { useQuery } from '@tanstack/react-query';
import axios, { isAxiosError } from 'axios';
import { Navigate, useLocation } from 'react-router';
import { Button, buttonClass } from '../components/Button.tsx';
import { Page, PageTitle } from '../components/Page.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { apiUrl } from '../lib/session.ts';

const shopUrl = import.meta.env.VITE_DEMO_SHOP_URL as string | undefined;

/** Visitors of the demo shop arrive here with the id of their visit, and leave with a link to it. */
export function DemoPage() {
  const { hash, search } = useLocation();
  const sessionId = hash.slice(1);
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['demo', sessionId],
    queryFn: async () => {
      const reply = await axios.post<unknown>(`${apiUrl}/api/demo/replay`, { sessionId });
      return newShareSchema.parse(reply.data);
    },
    // Every request makes a new link and ends the one before.
    staleTime: Infinity,
    refetchOnReconnect: false,
  });

  // "search" holds the moment of the bug. Going back must lead to the shop, and not here again.
  if (data) return <Navigate to={{ pathname: '/shared', search, hash: data.token }} replace />;
  if (isFetching || !error) {
    return (
      <Page>
        <p role="status">Getting your replay ready…</p>
      </Page>
    );
  }

  const status = isAxiosError(error) ? error.response?.status : undefined;
  const isMissing = status === 404 || status === 400;
  return (
    <Page narrow>
      <PageTitle>
        {isMissing ? 'There is no replay of this visit' : 'Your replay is not ready'}
      </PageTitle>
      <p className="mt-2 mb-6 text-soft">
        {isMissing
          ? 'Recordings of the demo shop are deleted after 14 days. Break something again to get a new one.'
          : toErrorResponse(error).error}
      </p>
      <div className="flex flex-wrap gap-2.5">
        {!isMissing && (
          <Button look="primary" onClick={() => void refetch()}>
            Try again
          </Button>
        )}
        {shopUrl && (
          <a href={shopUrl} className={buttonClass()}>
            Back to the demo shop
          </a>
        )}
      </div>
    </Page>
  );
}
