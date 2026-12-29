import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** The space around a page beside the sidebar. */
export function Page({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return (
    <div className={`px-4 py-7 sm:px-8 ${narrow ? 'max-w-3xl' : 'max-w-7xl'}`}>{children}</div>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{children}</h1>;
}

/** Shown instead of a page that is missing, private or could not be loaded. */
export function PageProblem({ title, text }: { title: string; text: string }) {
  return (
    <Page narrow>
      <PageTitle>{title}</PageTitle>
      <p className="mt-2 text-soft">{text}</p>
      <Link to="/" className="mt-6 inline-block font-medium underline">
        All projects
      </Link>
    </Page>
  );
}
