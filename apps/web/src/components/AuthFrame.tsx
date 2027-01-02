import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { exampleVisit } from '../lib/example-visits.ts';
import { Logo } from './Logo.tsx';
import { StripChart } from './StripChart.tsx';

/** The frame around pages about logging in. */
export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(24rem,2fr)_3fr]">
      <main className="px-5 py-7 sm:px-12">
        <Link to="/" className="inline-block rounded-sm">
          <Logo />
        </Link>
        <div className="mt-16 max-w-sm sm:mt-24">
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          {children}
        </div>
      </main>
      {/* The strip of an invented visit, only to look at. */}
      <div
        aria-hidden="true"
        className="hidden flex-col justify-end border-l border-line bg-side lg:flex"
      >
        <StripChart {...exampleVisit} className="h-[38vh] text-ink" />
      </div>
    </div>
  );
}
