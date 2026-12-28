import { createProjectSchema, emailSchema, originSchema, type Project } from '@bugreplay/shared';
import { isAxiosError } from 'axios';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '../components/Button.tsx';
import { ConfirmButton } from '../components/ConfirmButton.tsx';
import { OneFieldForm } from '../components/OneFieldForm.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { useProject, useProjectActions } from '../lib/projects.ts';
import { useSession } from '../lib/session.ts';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-10 border-t border-slate-200 pt-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function KeySection({ project }: { project: Project }) {
  const { rotateKey } = useProjectActions();
  const [message, setMessage] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(project.publicKey);
      setMessage('Copied');
    } catch {
      setMessage('Could not copy. Select the key and copy it yourself');
    }
  }

  return (
    <Section title="Project key">
      <p className="mt-1 text-slate-600">
        Tells BugReplay which project a recording belongs to. It will be visible in your website’s
        code, so it is not a secret.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <code className="rounded-md bg-slate-100 px-3 py-2 font-mono text-sm break-all">
          {project.publicKey}
        </code>
        <Button onClick={() => void copy()}>Copy key</Button>
        <span role="status" className="text-sm text-slate-600">
          {message}
        </span>
      </div>
      {project.role === 'owner' && (
        <div className="mt-4">
          <ConfirmButton
            label="Replace key"
            warning="The current key stops working at once. Websites that use it cannot record until you give them the new key."
            confirmLabel="Replace it now"
            cancelLabel="Keep current key"
            onConfirm={async () => {
              await rotateKey(project.id);
              setMessage('New key created');
            }}
          />
        </div>
      )}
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

export function ProjectPage() {
  const { id = '' } = useParams();
  const { data: project, error } = useProject(id);
  const { update } = useProjectActions();

  if (error) {
    const missing = isAxiosError(error) && error.response?.status === 404;
    return (
      <>
        <h1 className="text-2xl font-semibold">
          {missing ? 'Project not found' : 'This project could not be loaded'}
        </h1>
        <p className="mt-2 text-slate-600">
          {missing
            ? 'It does not exist, or you do not have access to it.'
            : toErrorResponse(error).error}
        </p>
        <Link to="/" className="mt-6 inline-block font-medium text-blue-700 underline">
          All projects
        </Link>
      </>
    );
  }
  if (!project) return <p role="status">Loading project…</p>;

  return (
    <>
      <Link to="/" className="text-sm font-medium text-blue-700 underline">
        All projects
      </Link>
      <h1 className="mt-3 text-2xl font-semibold wrap-anywhere">{project.name}</h1>
      <KeySection project={project} />
      <WebsitesSection project={project} />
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
    </>
  );
}
