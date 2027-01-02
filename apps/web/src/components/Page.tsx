import { isAxiosError } from 'axios';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { toErrorResponse } from '../lib/api.ts';

/** The space around a page beside the sidebar. */
export function Page({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return (
    <div className={`px-4 py-7 sm:px-8 ${narrow ? 'max-w-3xl' : 'max-w-7xl'}`}>{children}</div>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{children}</h1>;
}

/** True if the API says that something does not exist. It says the same about private things. */
export const isMissing = (error: unknown): boolean =>
  isAxiosError(error) && error.response?.status === 404;

interface PageProblemProps {
  thing: 'error' | 'project' | 'recording';
  error: unknown;
}

/** Shown instead of a page that is missing, private or could not be loaded. */
export function PageProblem({ thing, error }: PageProblemProps) {
  const missing = isMissing(error);
  return (
    <Page narrow>
      <PageTitle>
        {missing
          ? `${thing[0]!.toUpperCase()}${thing.slice(1)} not found`
          : `This ${thing} could not be loaded`}
      </PageTitle>
      <p className="mt-2 text-soft">
        {missing
          ? 'It does not exist, or you do not have access to it.'
          : toErrorResponse(error).error}
      </p>
      <Link to="/" className="mt-6 inline-block font-medium underline">
        All projects
      </Link>
    </Page>
  );
}
