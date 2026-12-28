/**
 * Runs SDK code inside someone else's website. Any problem here must stay here: losing a recording is
 * acceptable, breaking the website is not.
 */
export function safely<T>(run: () => T): T | undefined {
  try {
    return run();
  } catch {
    return undefined;
  }
}
