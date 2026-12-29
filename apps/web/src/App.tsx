import { QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router';
import { AppShell, PublicShell } from './components/AppShell.tsx';
import { Button } from './components/Button.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { createQueryClient } from './lib/query-client.ts';
import { restoreSession, startSession, useSession } from './lib/session.ts';
import { AuthPage } from './pages/AuthPage.tsx';
import { ErrorPage } from './pages/ErrorPage.tsx';
import { ErrorsPage } from './pages/ErrorsPage.tsx';
import { ProjectLayout } from './pages/ProjectLayout.tsx';
import { ProjectSettingsPage } from './pages/ProjectSettingsPage.tsx';
import { ProjectsPage } from './pages/ProjectsPage.tsx';
import { RecordingsPage } from './pages/RecordingsPage.tsx';
import { StatusPage } from './pages/StatusPage.tsx';

/** Loaded only when someone opens a recording, because the replay engine is large. */
const RecordingPage = lazy(() => import('./pages/RecordingPage.tsx'));
const SharedRecordingPage = lazy(() => import('./pages/SharedRecordingPage.tsx'));

function RecordingBoundary({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary message="This recording cannot be shown. Reload the page to try again.">
      <Suspense fallback={<p role="status">Loading recording…</p>}>{children}</Suspense>
    </ErrorBoundary>
  );
}

/** Shows its pages only to the right visitors. The API makes the real access decision. */
function SessionGate({ allow }: { allow: 'signed-in' | 'signed-out' }) {
  const { status } = useSession();
  // Here and not when the app starts, so a shared recording never tries to log anyone in.
  useEffect(startSession, []);
  if (status === allow) return <Outlet />;
  if (status === 'signed-in') return <Navigate to="/" replace />;
  if (status === 'signed-out') return <Navigate to="/login" replace />;

  return (
    <main className="mx-auto max-w-sm px-6 py-16 text-slate-900">
      {status === 'loading' ? (
        <p role="status">Loading…</p>
      ) : (
        <>
          <p role="alert">BugReplay cannot be reached right now.</p>
          <Button onClick={restoreSession} className="mt-4">
            Try again
          </Button>
        </>
      )}
    </main>
  );
}

function DataCache({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export function App() {
  const session = useSession();
  // The key gives every user a new, empty cache. Without it, the next person to log in here could
  // see the previous user's data, for example after a logout in another tab.
  const cacheOwner = session.status === 'signed-in' ? session.user.id : 'nobody';

  return (
    <DataCache key={cacheOwner}>
      <Routes>
        <Route element={<SessionGate allow="signed-in" />}>
          <Route element={<AppShell />}>
            <Route index element={<ProjectsPage />} />
            <Route path="errors/:id" element={<ErrorPage />} />
            <Route path="projects/:id" element={<ProjectLayout />}>
              <Route index element={<RecordingsPage />} />
              <Route path="errors" element={<ErrorsPage />} />
              <Route path="settings" element={<ProjectSettingsPage />} />
            </Route>
          </Route>
          <Route element={<AppShell wide />}>
            <Route
              path="recordings/:id"
              element={
                <RecordingBoundary>
                  <RecordingPage />
                </RecordingBoundary>
              }
            />
          </Route>
        </Route>
        <Route element={<SessionGate allow="signed-out" />}>
          {/* The keys give each form its own state when switching between them. */}
          <Route path="login" element={<AuthPage key="login" mode="login" />} />
          <Route path="register" element={<AuthPage key="register" mode="register" />} />
        </Route>
        <Route element={<PublicShell />}>
          <Route
            path="shared"
            element={
              <RecordingBoundary>
                <SharedRecordingPage />
              </RecordingBoundary>
            }
          />
        </Route>
        <Route path="status" element={<StatusPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </DataCache>
  );
}
