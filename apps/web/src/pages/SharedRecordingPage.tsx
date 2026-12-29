import { sharedRecordingSchema } from '@bugreplay/shared';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useCallback, useMemo } from 'react';
import { useLocation } from 'react-router';
import { Page, PageTitle } from '../components/Page.tsx';
import { RecordingHeader, RecordingPlayer } from '../components/RecordingPlayer.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { formatDate } from '../lib/format-date.ts';
import type { GetChunks } from '../lib/load-recording.ts';
import { createSharedApi, sharedLink } from '../lib/shared.ts';

function SharedRecording({ token }: { token: string }) {
  const sharedApi = useMemo(() => createSharedApi(token), [token]);
  const details = useQuery({
    queryKey: ['shared', token],
    queryFn: async () => sharedRecordingSchema.parse((await sharedApi.get<unknown>('')).data),
  });
  const getChunks: GetChunks = useCallback(
    async (params, signal) => (await sharedApi.get<unknown>('/chunks', { params, signal })).data,
    [sharedApi],
  );

  if (details.isError) {
    const ended = isAxiosError(details.error) && details.error.response?.status === 404;
    return (
      <Page narrow>
        <PageTitle>
          {ended ? 'This link no longer works' : 'This recording could not be loaded'}
        </PageTitle>
        <p className="mt-2 text-soft">
          {ended
            ? 'It has ended or was stopped. Ask the person who sent it for a new one.'
            : toErrorResponse(details.error).error}
        </p>
      </Page>
    );
  }
  if (!details.data) {
    return (
      <Page>
        <p role="status">Loading recording…</p>
      </Page>
    );
  }

  return (
    <>
      <RecordingHeader
        details={details.data}
        note={<span>This link works until {formatDate(details.data.expiresAt)}</span>}
      />
      <RecordingPlayer
        queryKey={['shared', token, 'content']}
        getChunks={getChunks}
        linkTo={(seconds) => sharedLink(token, seconds)}
      />
    </>
  );
}

/** One recording for people without an account. It never asks for a login. */
export default function SharedRecordingPage() {
  const token = useLocation().hash.slice(1);
  // The key starts from the beginning if another link is opened in the same tab.
  return <SharedRecording key={token} token={token} />;
}
