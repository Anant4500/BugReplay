import type { Project } from '@bugreplay/shared';
import { isAxiosError } from 'axios';
import { Outlet, useOutletContext, useParams } from 'react-router';
import { Page, PageProblem } from '../components/Page.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { useProject } from '../lib/projects.ts';

/** The project of the current page. Only for pages inside ProjectLayout. */
export const useCurrentProject = () => useOutletContext<Project>();

/** Loads the project of the address for the pages inside. The sidebar shows its name. */
export function ProjectLayout() {
  const { id = '' } = useParams();
  const { data: project, error } = useProject(id);

  if (error) {
    const missing = isAxiosError(error) && error.response?.status === 404;
    return (
      <PageProblem
        title={missing ? 'Project not found' : 'This project could not be loaded'}
        text={
          missing
            ? 'It does not exist, or you do not have access to it.'
            : toErrorResponse(error).error
        }
      />
    );
  }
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
