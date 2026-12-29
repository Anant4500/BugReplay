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
import { Select } from './Select.tsx';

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
  const [linkId, boxId] = [useId(), useId()];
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
    <Select
      label={share ? 'A new link works for' : 'The link works for'}
      value={days}
      onChange={(event) => setDays(Number(event.target.value))}
    >
      {SHARE_DAYS.map((value) => (
        <option key={value} value={value}>
          {value === 1 ? '1 day' : `${value} days`}
        </option>
      ))}
    </Select>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        {share && <span className="text-soft">Shared until {formatDate(share.expiresAt)}</span>}
        <Button
          look="primary"
          aria-expanded={isOpen}
          aria-controls={boxId}
          onClick={() => setIsOpen((value) => !value)}
        >
          Share
        </Button>
      </div>
      <section
        id={boxId}
        hidden={!isOpen}
        aria-label="Share this recording"
        className="basis-full rounded-lg border border-line p-5"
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
              className="mt-1 h-10 w-full rounded-[7px] border border-field bg-sunk px-3"
            />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <CopyButton key={link} label="Copy link" text={link} />
            </div>
            <p className="mt-3 text-sm text-soft">Copy it now. For safety it is shown only once.</p>
          </div>
        )}
        {share && !link && (
          <p className="mt-4 text-soft">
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
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        )}
      </section>
    </>
  );
}
