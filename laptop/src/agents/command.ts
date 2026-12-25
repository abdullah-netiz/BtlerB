import type { Agent } from './agent.ts';

/** Any shell command. It counts as working until it exits. */
export const command: Agent = {
  name: 'command',
  initialState: 'working',
  command: (prompt) => ['bash', '-lc', prompt],
};
