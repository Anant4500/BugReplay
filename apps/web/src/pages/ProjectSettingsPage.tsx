import {
  createProjectSchema,
  emailSchema,
  originSchema,
  RECORDING_DAYS,
  type Project,
} from '@bugreplay/shared';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { Button } from '../components/Button.tsx';
import { CopyButton } from '../components/CopyButton.tsx';
import { ConfirmButton } from '../components/ConfirmButton.tsx';
import { OneFieldForm } from '../components/OneFieldForm.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { useProjectActions } from '../lib/projects.ts';
import { apiUrl, useSession } from '../lib/session.ts';
import { useCurrentProject } from './ProjectLayout.tsx';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="mt-10 border-t border-slate-200 pt-6 first-of-type:mt-6 first-of-type:border-t-0 first-of-type:pt-0"
    >
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function KeySection({ project }: { project: Project }) {
  const { rotateKey } = useProjectActions();

  return (
    <Section title="Project key">
      <p className="mt-1 text-slate-600">
        Tells BugReplay which project a recording belongs to. It will be visible in your website’s
        code, so it is not a secret. Recordings are kept for {RECORDING_DAYS} days.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <code className="rounded-md bg-slate-100 px-3 py-2 font-mono text-sm break-all">
          {project.publicKey}
        </code>
        <CopyButton label="Copy key" text={project.publicKey} />
      </div>
      {project.role === 'owner' && (
        <div className="mt-4">
          <ConfirmButton
            label="Replace key"
            warning="The current key stops working at once. Websites that use it cannot record until you give them the new key."
            confirmLabel="Replace it now"
            cancelLabel="Keep current key"
            onConfirm={() => rotateKey(project.id)}
          />
        </div>
      )}
    </Section>
  );
}

function InstallSection({ project }: { project: Project }) {
  const code = `import { init } from 'bugreplay-sdk';

init({
  projectKey: '${project.publicKey}',
  endpoint: '${apiUrl}/ingest/v1/batch',
});`;

  return (
    <Section title="Add it to your website">
      <p className="mt-1 text-slate-600">
        Run this as early as possible on every page. Areas marked{' '}
        <code className="font-mono text-sm">data-private</code> are never recorded.
      </p>
      <pre
        tabIndex={0}
        aria-label="Code for your website"
        className="mt-4 overflow-x-auto rounded-md bg-slate-100 p-4 font-mono text-sm focus-visible:outline-2 focus-visible:outline-blue-700"
      >
        {code}
      </pre>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <CopyButton label="Copy code" text={code} />
      </div>
      <p className="mt-3 text-sm text-slate-600">
        The package is not on npm yet. For now it is in this project’s{' '}
        <code className="font-mono">packages/sdk</code> folder.
      </p>
    </Section>
  );
}

/** Rows with an optional remove button. Shows why a removal failed. */
function RemovableList(props: {
  items: { id: string; text: string; note?: string; onRemove?: (() => Promise<unknown>) | false }[];
}) {
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState<string>();

  async function remove(id: string, action: () => Promise<unknown>) {
    setPending(id);
    setError(undefined);
    try {
      await action();
    } catch (caught) {
      setError(toErrorResponse(caught).error);
    } finally {
      setPending(undefined);
    }
  }

  return (
    <>
      <ul className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
        {props.items.map(({ id, text, note, onRemove }) => (
          <li key={id} className="flex min-h-14 items-center justify-between gap-4 py-2">
            <span className="min-w-0 wrap-anywhere">{text}</span>
            <span className="flex items-center gap-4 text-sm text-slate-600">
              {note}
              {onRemove && (
                <Button
                  aria-label={`Remove ${text}`}
                  disabled={pending !== undefined}
                  onClick={() => void remove(id, onRemove)}
                >
                  Remove
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </>
  );
}

function WebsitesSection({ project }: { project: Project }) {
  const { update } = useProjectActions();
  const { id, allowedOrigins } = project;
  const isOwner = project.role === 'owner';

  return (
    <Section title="Allowed websites">
      <p className="mt-1 text-slate-600">
        {allowedOrigins.length === 0
          ? 'None yet. Recordings will be refused until a website is added.'
          : 'Only these addresses may send recordings.'}
      </p>
      {allowedOrigins.length > 0 && (
        <RemovableList
          items={allowedOrigins.map((origin) => ({
            id: origin,
            text: origin,
            onRemove:
              isOwner &&
              (() => update(id, { allowedOrigins: allowedOrigins.filter((o) => o !== origin) })),
          }))}
        />
      )}
      {isOwner && (
        <div className="mt-5">
          <OneFieldForm
            label="Website address"
            type="url"
            placeholder="https://shop.example.com"
            submitLabel="Add website"
            schema={originSchema}
            onSave={(origin) => update(id, { allowedOrigins: [...allowedOrigins, origin] })}
          />
        </div>
      )}
    </Section>
  );
}

function MembersSection({ project }: { project: Project }) {
  const session = useSession();
  const navigate = useNavigate();
  const { addMember, removeMember, leave } = useProjectActions();
  const isOwner = project.role === 'owner';
  const myId = session.status === 'signed-in' ? session.user.id : undefined;

  return (
    <Section title="Members">
      <p className="mt-1 text-slate-600">
        Members can see everything in this project. Only the owner can change it.
      </p>
      <RemovableList
        items={project.members.map(({ userId, email, role }) => ({
          id: userId,
          text: email,
          note: role === 'owner' ? 'Owner' : 'Member',
          onRemove: isOwner && role !== 'owner' && (() => removeMember(project.id, userId)),
        }))}
      />
      <div className="mt-5">
        {isOwner && (
          <OneFieldForm
            label="Email"
            type="email"
            hint="They need a BugReplay account first."
            submitLabel="Add member"
            schema={emailSchema}
            onSave={(email) => addMember(project.id, email)}
          />
        )}
        {!isOwner && myId && (
          <ConfirmButton
            label="Leave project"
            warning="You will lose access. Only the owner can add you again."
            confirmLabel="Leave now"
            cancelLabel="Stay"
            onConfirm={() => leave(project.id, myId, () => navigate('/'))}
          />
        )}
      </div>
    </Section>
  );
}

function AlertsSection({ project }: { project: Project }) {
  const { setEmailAlerts } = useProjectActions();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function change(enabled: boolean) {
    setPending(true);
    setError(undefined);
    try {
      await setEmailAlerts(project.id, enabled);
    } catch (caught) {
      setError(toErrorResponse(caught).error);
    } finally {
      setPending(false);
    }
  }

  return (
    <Section title="Email alerts">
      <label className="mt-3 flex items-start gap-3">
        <input
          type="checkbox"
          checked={project.emailAlerts}
          disabled={pending}
          aria-describedby="alerts-note"
          onChange={(event) => void change(event.target.checked)}
          className="mt-1 size-4 accent-blue-700"
        />
        <span className="font-medium">Email me about new errors</span>
      </label>
      <p id="alerts-note" className="mt-1 ml-7 text-slate-600">
        One email for each new error, and one if a resolved error comes back. This changes only your
        own emails.
      </p>
      {error && (
        <p role="alert" className="mt-2 ml-7 text-sm text-red-700">
          {error}
        </p>
      )}
    </Section>
  );
}

function DeleteSection({ project }: { project: Project }) {
  const { remove } = useProjectActions();
  const navigate = useNavigate();
  const nameSchema = z
    .string()
    .trim()
    .refine((text) => text === project.name, 'This is not the name of this project');

  return (
    <Section title="Delete project">
      <p className="mt-1 text-slate-600">
        Deletes the project with all recordings and errors, for every member. This cannot be undone.
      </p>
      <div className="mt-4">
        <OneFieldForm
          label={`Type “${project.name}” to confirm`}
          submitLabel="Delete project"
          look="danger"
          schema={nameSchema}
          onSave={() => remove(project.id, () => navigate('/'))}
        />
      </div>
    </Section>
  );
}

export function ProjectSettingsPage() {
  const project = useCurrentProject();
  const { update } = useProjectActions();

  return (
    <>
      <KeySection project={project} />
      <WebsitesSection project={project} />
      <InstallSection project={project} />
      <AlertsSection project={project} />
      <MembersSection project={project} />
      {project.role === 'owner' && (
        <Section title="Project name">
          <div className="mt-4">
            <OneFieldForm
              label="Name"
              submitLabel="Save name"
              initialValue={project.name}
              schema={createProjectSchema.shape.name}
              onSave={(name) => update(project.id, { name })}
            />
          </div>
        </Section>
      )}
      {project.role === 'owner' && <DeleteSection project={project} />}
    </>
  );
}
