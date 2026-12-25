import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Manager } from '../src/manager.ts';
import { Store } from '../src/store.ts';
import type { Tmux } from '../src/tmux.ts';

test('an agent stuck at startup asks for input, then recovers', async () => {
  const names = new Set<string>();
  const tmux = {
    start: async (name: string) => void names.add(name),
    statuses: async () => new Map([...names].map((name) => [name, { dead: false, exitCode: null }])),
  } as unknown as Tmux;
  const store = new Store(':memory:');
  const manager = new Manager(store, tmux, () => ({ hookCommand: 'hook' }), -1);

  const { id, state } = await manager.start({ agent: 'claude', prompt: 'hi', cwd: '/' });
  assert.equal(state, 'starting');
  await manager.poll();
  assert.equal(manager.get(id).state, 'needs_input');
  manager.handleEvent(id, { hook_event_name: 'UserPromptSubmit', prompt: 'hi' });
  await manager.poll();
  assert.equal(manager.get(id).state, 'working');
  store.close();
});
