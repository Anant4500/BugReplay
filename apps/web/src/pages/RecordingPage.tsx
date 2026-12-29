import { sessionDetailSchema, type SessionDetail } from '@bugreplay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Link, useNavigate, useParams } from 'react-router';
import { ConfirmButton } from '../components/ConfirmButton.tsx';
import { Page, PageProblem } from '../components/Page.tsx';
import { RecordingHeader, RecordingPlayer } from '../components/RecordingPlayer.tsx';
import { useShellProject } from '../components/shell-project.ts';
import { ShareBox } from '../components/ShareBox.tsx';
import { api, toErrorResponse } from '../lib/api.ts';
import { formatDate } from '../lib/format-date.ts';
import { recordingKey } from '../lib/sessions.ts';

function KeptUntil({ details }: { details: SessionDetail }) {
  const { id, projectId, keptUntil, canDelete } = details;
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function remove() {
    await api.delete(`/api/sessions/${encodeURIComponent(id)}`);
    await navigate(`/projects/${projectId}/recordings`, { replace: true });
    queryClient.removeQueries({ queryKey: recordingKey(id) });
    // The list and the errors that led to this recording.
    await queryClient.invalidateQueries();
  }

  return (
    <section aria-label="Storage" className="border-t border-line px-4 py-6 sm:px-7">
      <p className="text-soft">
        Kept until <time dateTime={keptUntil}>{formatDate(keptUntil)}</time>, then it is deleted
        automatically.
      </p>
      {canDelete && (
        <div className="mt-4">
          <ConfirmButton
            label="Delete recording"
            warning="It disappears for everyone at once, also for people with a link. This cannot be undone."
            confirmLabel="Delete it now"
            cancelLabel="Keep it"
            onConfirm={remove}
          />
        </div>
      )}
    </section>
  );
}

function MemberRecording({ id }: { id: string }) {
  const path = `/api/sessions/${encodeURIComponent(id)}`;
  const details = useQuery({
    queryKey: recordingKey(id),
    queryFn: async () => sessionDetailSchema.parse((await api.get<unknown>(path)).data),
  });
  useShellProject(details.data?.projectId);

  if (details.isError) {
    const missing = isAxiosError(details.error) && details.error.response?.status === 404;
    return (
      <PageProblem
        title={missing ? 'Recording not found' : 'This recording could not be loaded'}
        text={
          missing
            ? 'It does not exist, or you do not have access to it.'
            : toErrorResponse(details.error).error
        }
      />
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
        back={
          <Link
            to={`/projects/${details.data.projectId}/recordings`}
            className="text-sm text-soft hover:underline"
          >
            All recordings
          </Link>
        }
      >
        <ShareBox sessionId={id} share={details.data.share} />
      </RecordingHeader>
      <RecordingPlayer
        queryKey={[...recordingKey(id), 'content']}
        getChunks={async (params, signal) =>
          (await api.get<unknown>(`${path}/chunks`, { params, signal })).data
        }
        linkTo={(seconds) => `${window.location.origin}/recordings/${id}?t=${seconds}`}
      />
      <KeptUntil details={details.data} />
    </>
  );
}

export default function RecordingPage() {
  const { id = '' } = useParams();
  return <MemberRecording key={id} id={id} />;
}
