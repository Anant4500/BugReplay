/** Every file of a project starts with this, so all of them can be found without the database. */
export const projectPrefix = (projectId: string) => `projects/${projectId}/`;

export const recordingPrefix = (projectId: string, sessionId: string) =>
  `${projectPrefix(projectId)}sessions/${sessionId}/`;

export const chunkKey = (projectId: string, sessionId: string, seq: number) =>
  `${recordingPrefix(projectId, sessionId)}${seq}.json.gz`;

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const CHUNK_KEY = new RegExp(`^projects/${UUID}/sessions/(${UUID})/\\d+\\.json\\.gz$`);

/** The recording that a file belongs to, or null if the name is not one of ours. */
export const sessionIdOf = (key: string) => CHUNK_KEY.exec(key)?.[1] ?? null;
