import { createProjectSchema } from '@bugreplay/shared';
import { Link, useNavigate } from 'react-router';
import { OneFieldForm } from '../components/OneFieldForm.tsx';
import { Page, PageTitle } from '../components/Page.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { useProjectActions, useProjects } from '../lib/projects.ts';

export function ProjectsPage() {
  const { data: projects, error } = useProjects();
  const { create } = useProjectActions();
  const navigate = useNavigate();

  return (
    <Page narrow>
      <PageTitle>Projects</PageTitle>
      <p className="mt-1 text-soft">One project for each website you want to record.</p>

      <section className="mt-7" aria-label="Your projects">
        {error && <p role="alert">{toErrorResponse(error).error}</p>}
        {!projects && !error && <p role="status">Loading projects…</p>}
        {projects?.length === 0 && <p>You have no projects yet. Create the first one below.</p>}
        {projects && projects.length > 0 && (
          <ul className="border-b border-line">
            {projects.map(({ id, name, role }) => (
              <li key={id} className="border-t border-line">
                <Link
                  to={`/projects/${id}`}
                  className="flex items-baseline justify-between gap-4 py-4 hover:bg-sunk"
                >
                  <span className="min-w-0 text-base font-semibold wrap-anywhere">{name}</span>
                  <span className="text-soft">{role === 'owner' ? 'Owner' : 'Member'}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10" aria-labelledby="new-project">
        <h2 id="new-project" className="mb-4 text-lg font-semibold">
          New project
        </h2>
        <OneFieldForm
          label="Name"
          placeholder="My shop"
          submitLabel="Create project"
          look="primary"
          schema={createProjectSchema.shape.name}
          onSave={async (name) => {
            const { id } = await create(name);
            await navigate(`/projects/${id}/settings`);
          }}
        />
      </section>
    </Page>
  );
}
