import { createProjectSchema } from '@bugreplay/shared';
import { Link, useNavigate } from 'react-router';
import { OneFieldForm } from '../components/OneFieldForm.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { useProjectActions, useProjects } from '../lib/projects.ts';

export function ProjectsPage() {
  const { data: projects, error } = useProjects();
  const { create } = useProjectActions();
  const navigate = useNavigate();

  return (
    <>
      <h1 className="text-2xl font-semibold">Projects</h1>
      <p className="mt-2 text-slate-600">One project for each website you want to record.</p>

      <section className="mt-8" aria-label="Your projects">
        {error && <p role="alert">{toErrorResponse(error).error}</p>}
        {!projects && !error && <p role="status">Loading projects…</p>}
        {projects?.length === 0 && <p>You have no projects yet. Create the first one below.</p>}
        {projects && projects.length > 0 && (
          <ul className="divide-y divide-slate-200 border-y border-slate-200">
            {projects.map(({ id, name, role }) => (
              <li key={id}>
                <Link
                  to={`/projects/${id}`}
                  className="flex items-baseline justify-between gap-4 py-4 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700"
                >
                  <span className="min-w-0 font-medium wrap-anywhere">{name}</span>
                  <span className="text-sm text-slate-600">
                    {role === 'owner' ? 'Owner' : 'Member'}
                  </span>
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
    </>
  );
}
