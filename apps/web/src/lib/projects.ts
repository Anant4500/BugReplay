import {
  projectListSchema,
  projectSchema,
  type Project,
  type ProjectChanges,
} from '@bugreplay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';

const listKey = ['projects'];
const projectKey = (id: string) => ['projects', id];
const pathOf = (id: string) => `/api/projects/${encodeURIComponent(id)}`;

export function useProjects() {
  return useQuery({
    queryKey: listKey,
    queryFn: async () => {
      const { data } = await api.get<unknown>('/api/projects');
      return projectListSchema.parse(data).projects;
    },
  });
}

export function useProject(id: string) {
  return useQuery({
    queryKey: projectKey(id),
    queryFn: async () => projectSchema.parse((await api.get<unknown>(pathOf(id))).data),
  });
}

/** Changes to projects. Each one shows the server's answer at once and reloads the list. */
export function useProjectActions() {
  const queryClient = useQueryClient();

  async function save(answer: Promise<{ data: unknown }>): Promise<Project> {
    const project = projectSchema.parse((await answer).data);
    queryClient.setQueryData(projectKey(project.id), project);
    await queryClient.invalidateQueries({ queryKey: listKey, exact: true });
    return project;
  }

  /** `onClosed` must close the project's page, before its data is removed. */
  async function forget(id: string, onClosed: () => void | Promise<void>) {
    await onClosed();
    queryClient.removeQueries({ queryKey: projectKey(id) });
    await queryClient.invalidateQueries({ queryKey: listKey, exact: true });
  }

  return {
    create: (name: string) => save(api.post('/api/projects', { name })),
    update: (id: string, changes: ProjectChanges) => save(api.patch(pathOf(id), changes)),
    setEmailAlerts: (id: string, emailAlerts: boolean) =>
      save(api.patch(`${pathOf(id)}/alerts`, { emailAlerts })),
    rotateKey: (id: string) => save(api.post(`${pathOf(id)}/rotate-key`)),
    addMember: (id: string, email: string) => save(api.post(`${pathOf(id)}/members`, { email })),
    removeMember: async (id: string, userId: string) => {
      await api.delete(`${pathOf(id)}/members/${encodeURIComponent(userId)}`);
      await queryClient.invalidateQueries({ queryKey: projectKey(id) });
    },
    leave: async (id: string, userId: string, onClosed: () => void | Promise<void>) => {
      await api.delete(`${pathOf(id)}/members/${encodeURIComponent(userId)}`);
      await forget(id, onClosed);
    },
    remove: async (id: string, onClosed: () => void | Promise<void>) => {
      await api.delete(pathOf(id));
      await forget(id, onClosed);
    },
  };
}
