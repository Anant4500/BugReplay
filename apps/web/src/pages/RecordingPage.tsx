import { sessionDetailSchema } from '@bugreplay/shared';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Link, useParams } from 'react-router';
import { RecordingHeader, RecordingPlayer } from '../components/RecordingPlayer.tsx';
import { ShareBox } from '../components/ShareBox.tsx';
import { api, toErrorResponse } from '../lib/api.ts';
import { recordingKey } from '../lib/sessions.ts';

function MemberRecording({ id }: { id: string }) {
  const path = `/api/sessions/${encodeURIComponent(id)}`;
  const details = useQuery({
    queryKey: recordingKey(id),
    queryFn: async () => sessionDetailSchema.parse((await api.get<unknown>(path)).data),
  });

  if (details.isError) {
    const missing = isAxiosError(details.error) && details.error.response?.status === 404;
    return (
      <>
        <h1 className="text-2xl font-semibold">
          {missing ? 'Recording not found' : 'This recording could not be loaded'}
        </h1>
        <p className="mt-2 text-slate-600">
          {missing
            ? 'It does not exist, or you do not have access to it.'
            : toErrorResponse(details.error).error}
        </p>
        <Link to="/" className="mt-6 inline-block font-medium text-blue-700 underline">
          All projects
        </Link>
      </>
    );
  }
  if (!details.data) return <p role="status">Loading recording…</p>;

  return (
    <>
      <Link
        to={`/projects/${details.data.projectId}`}
        className="text-sm font-medium text-blue-700 underline"
      >
        All recordings
      </Link>
      <RecordingHeader details={details.data} />
      <ShareBox sessionId={id} share={details.data.share} />
      <RecordingPlayer
        queryKey={[...recordingKey(id), 'content']}
        getChunks={async (params, signal) =>
          (await api.get<unknown>(`${path}/chunks`, { params, signal })).data
        }
        linkTo={(seconds) => `${window.location.origin}/recordings/${id}?t=${seconds}`}
      />
    </>
  );
}

export default function RecordingPage() {
  const { id = '' } = useParams();
  return <MemberRecording key={id} id={id} />;
}
