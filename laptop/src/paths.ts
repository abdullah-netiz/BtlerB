import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Paths {
  api: string;
  tmux: string;
  db: string;
  browserProfile: string;
  browserOutput: string;
}

/** BUTLER_HOME puts everything in one folder, which keeps tests isolated. */
export function getPaths(env: NodeJS.ProcessEnv = process.env): Paths {
  const state =
    env.BUTLER_HOME ?? join(env.XDG_STATE_HOME ?? join(homedir(), '.local/state'), 'butler');
  const runtime =
    env.BUTLER_HOME ?? (env.XDG_RUNTIME_DIR ? join(env.XDG_RUNTIME_DIR, 'butler') : state);
  for (const dir of [state, runtime]) mkdirSync(dir, { recursive: true, mode: 0o700 });
  return {
    api: join(runtime, 'butler.sock'),
    tmux: join(runtime, 'tmux.sock'),
    db: join(state, 'butler.db'),
    browserProfile: join(state, 'browser'),
    browserOutput: join(state, 'browser-output'),
  };
}
