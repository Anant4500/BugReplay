import { createContext, useContext, useEffect } from 'react';

export const ShellProjectContext = createContext<(projectId: string | null) => void>(() => {});

/**
 * Tells the sidebar which project a page belongs to. Only for pages whose address does not contain the
 * project, such as one recording.
 */
export function useShellProject(projectId: string | undefined): void {
  const show = useContext(ShellProjectContext);
  useEffect(() => {
    if (!projectId) return;
    show(projectId);
    return () => show(null);
  }, [show, projectId]);
}
