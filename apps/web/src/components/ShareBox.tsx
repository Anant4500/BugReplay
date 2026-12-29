import { newShareSchema, SHARE_DAYS, type SessionDetail } from '@bugreplay/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { api, toErrorResponse } from '../lib/api.ts';
import { formatDate } from '../lib/format-date.ts';
import { recordingKey } from '../lib/sessions.ts';
import { sharedLink } from '../lib/shared.ts';
import { Button } from './Button.tsx';
import { ConfirmButton } from './ConfirmButton.tsx';
import { CopyButton } from './CopyButton.tsx';

interface ShareBoxProps {
  sessionId: string;
  share: SessionDetail['share'];
}

/** Creates and stops the link that shows this recording to people without an account. */
export function ShareBox({ sessionId, share }: ShareBoxProps) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [days, setDays] = useState(7);
  // Only here, and only until the page closes. The server cannot show it again.
  const [link, setLink] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [periodId, linkId, boxId] = [useId(), useId(), useId()];
  const path = `/api/sessions/${encodeURIComponent(sessionId)}/share`;

  function showShare(next: SessionDetail['share']) {
    queryClient.setQueryData<SessionDetail>(
      recordingKey(sessionId),
      (details) => details && { ...details, share: next },
    );
  }

  async function create() {
    const { token, expiresAt } = newShareSchema.parse((await api.post(path, { days })).data);
    setLink(sharedLink(token));
    showShare({ expiresAt });
  }

  async function createFirst() {
    setPending(true);
    setError(undefined);
    try {
      await create();
    } catch (caught) {
      setError(toErrorResponse(caught).error);
    } finally {
      setPending(false);
    }
  }

  async function stop() {
    await api.delete(path);
    setLink(undefined);
    showShare(null);
  }

  const period = (
    <div>
      <label htmlFor={periodId} className="block text-sm font-medium">
        {share ? 'A new link works for' : 'The link works for'}
      </label>
      <select
        id={periodId}
        value={days}
        onChange={(event) => setDays(Number(event.target.value))}
        className="mt-1 h-10.5 rounded-md border border-slate-400 bg-white px-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
      >
        {SHARE_DAYS.map((value) => (
          <option key={value} value={value}>
            {value === 1 ? '1 day' : `${value} days`}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          aria-expanded={isOpen}
          aria-controls={boxId}
          onClick={() => setIsOpen((value) => !value)}
        >
          Share
        </Button>
        {share && (
          <span className="text-sm text-slate-600">Shared until {formatDate(share.expiresAt)}</span>
        )}
      </div>
      <section
        id={boxId}
        hidden={!isOpen}
        aria-label="Share this recording"
        className="mt-3 max-w-2xl rounded-md border border-slate-300 p-4"
      >
        <p>
          Anyone with the link can watch this recording and see its console messages and requests,
          without an account. Nothing else in the project is visible.
        </p>
        {link && (
          <div className="mt-4">
            <label htmlFor={linkId} className="block text-sm font-medium">
              Link
            </label>
            <input
              id={linkId}
              readOnly
              value={link}
              onFocus={(event) => event.target.select()}
              className="mt-1 h-10.5 w-full rounded-md border border-slate-400 bg-slate-50 px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
            />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <CopyButton key={link} label="Copy link" text={link} />
            </div>
            <p className="mt-3 text-sm text-slate-600">
              Copy it now. For safety it is shown only once.
            </p>
          </div>
        )}
        {share && !link && (
          <p className="mt-4 text-slate-600">
            This recording has a link. It was shown only once, when it was created. If you lost it,
            create a new one.
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-end gap-3">
          {period}
          {share ? (
            <>
              <ConfirmButton
                label="Create a new link"
                warning="The current link stops working at once."
                confirmLabel="Replace the link"
                cancelLabel="Keep the current link"
                onConfirm={create}
              />
              <ConfirmButton
                label="Stop sharing"
                warning="The link stops working at once. Someone who is watching right now can finish."
                confirmLabel="Stop sharing now"
                cancelLabel="Keep sharing"
                onConfirm={stop}
              />
            </>
          ) : (
            <Button look="primary" disabled={pending} onClick={() => void createFirst()}>
              Create link
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
