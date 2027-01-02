import { useState } from 'react';
import { toErrorResponse } from './api.ts';

/** For a button that asks the server for something: whether it is still working, and why it failed. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function run(action: () => Promise<unknown>): Promise<void> {
    setPending(true);
    setProblem(undefined);
    try {
      await action();
    } catch (caught) {
      setProblem(toErrorResponse(caught).error);
    } finally {
      setPending(false);
    }
  }

  return { pending, problem, run };
}
