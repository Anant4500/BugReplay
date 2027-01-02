import type { Project } from '@bugreplay/shared';
import { Outlet, useOutletContext, useParams } from 'react-router';
import { Page, PageProblem } from '../components/Page.tsx';
import { useProject } from '../lib/projects.ts';

/** The project of the current page. Only for pages inside ProjectLayout. */
export const useCurrentProject = () => useOutletContext<Project>();

/** Loads the project of the address for the pages inside. The sidebar shows its name. */
export function ProjectLayout() {
  const { id = '' } = useParams();
  const { data: project, error } = useProject(id);

  if (error) return <PageProblem thing="project" error={error} />;
  if (!project) {
    return (
      <Page>
        <p role="status">Loading project…</p>
      </Page>
    );
  }
  // The key gives the next project its own filters and forms.
  return <Outlet key={project.id} context={project} />;
}
