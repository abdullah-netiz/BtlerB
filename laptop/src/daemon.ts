import { chmodSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { browserTools } from './browser.ts';
import { call } from './client.ts';
import { Manager } from './manager.ts';
import type { Paths } from './paths.ts';
import { Remote } from './remote.ts';
import { createApi } from './server.ts';
import { Store } from './store.ts';
import { Tmux } from './tmux.ts';

const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

export async function runDaemon(paths: Paths, pollMs = 1000): Promise<() => Promise<void>> {
  const alive = await call(paths.api, 'GET', '/tasks').then(() => true, () => false);
  if (alive) throw new Error('Butler is already running');
  rmSync(paths.api, { force: true }); // left behind by a crash

  const bin = fileURLToPath(new URL('../bin/butler.mjs', import.meta.url));
  // Full paths: the agent's shell may have an older Node, or none.
  const hook = (id: string) => [process.execPath, bin, 'hook', id, paths.api].map(quote).join(' ');

  const store = new Store(paths.db);
  chmodSync(paths.db, 0o600);
  const manager = new Manager(store, new Tmux(paths.tmux), (id) => ({ hookCommand: hook(id), browser: browserTools(paths) }));
  const remote = new Remote(store, manager);
  const server = createApi(manager, remote);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(paths.api, resolve);
  });
  chmodSync(paths.api, 0o600);

  let closed = false;
  let timer: NodeJS.Timeout;
  let polling = Promise.resolve();
  const loop = () => {
    polling = manager
      .poll()
      .catch((error) => console.error('Poll failed:', error))
      .then(() => {
        if (!closed) timer = setTimeout(loop, pollMs);
      });
  };
  loop();

  return async () => {
    closed = true;
    clearTimeout(timer);
    await polling;
    remote.close();
    const done = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await done;
    store.close();
  };
}
