import type { Project } from '@bugreplay/shared';
import { isAxiosError } from 'axios';
import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router';
import { toErrorResponse } from '../lib/api.ts';
import { useProject } from '../lib/projects.ts';

/** The project of the current page. Only for pages inside ProjectLayout. */
export const useCurrentProject = () => useOutletContext<Project>();

const tabs = [
  { to: '.', label: 'Recordings', end: true },
  { to: 'errors', label: 'Errors', end: false },
  { to: 'settings', label: 'Settings', end: false },
];

export function ProjectLayout() {
  const { id = '' } = useParams();
  const { data: project, error } = useProject(id);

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
      <nav aria-label="Project" className="mt-4 flex gap-6 border-b border-slate-200">
        {tabs.map(({ to, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className="-mb-px border-b-2 border-transparent py-2 font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700 aria-[current=page]:border-blue-700 aria-[current=page]:text-slate-900"
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet context={project} />
    </>
  );
}
