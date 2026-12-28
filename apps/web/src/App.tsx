import { Navigate, Outlet, Route, Routes } from 'react-router';
import { restoreSession, useSession } from './lib/session.ts';
import { AuthPage } from './pages/AuthPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { StatusPage } from './pages/StatusPage.tsx';

/** Shows its pages only to the right visitors. The API makes the real access decision. */
function SessionGate({ allow }: { allow: 'signed-in' | 'signed-out' }) {
  const { status } = useSession();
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
          <button
            type="button"
            onClick={restoreSession}
            className="mt-4 rounded-md border border-slate-400 px-3 py-1.5 font-medium hover:bg-slate-100"
          >
            Try again
          </button>
        </>
      )}
    </main>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<SessionGate allow="signed-in" />}>
        <Route index element={<HomePage />} />
      </Route>
      <Route element={<SessionGate allow="signed-out" />}>
        {/* The keys give each form its own state when switching between them. */}
        <Route path="login" element={<AuthPage key="login" mode="login" />} />
        <Route path="register" element={<AuthPage key="register" mode="register" />} />
      </Route>
      <Route path="status" element={<StatusPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
