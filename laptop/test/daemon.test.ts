import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { call, events } from '../src/client.ts';
import { runDaemon } from '../src/daemon.ts';
import { getPaths, type Paths } from '../src/paths.ts';
import type { Task } from '../src/types.ts';

let home: string;
let paths: Paths;
let close: () => Promise<void>;

const start = (prompt: string) => call<Task>(paths.api, 'POST', '/tasks', { agent: 'command', cwd: home, prompt });
const get = (id: string) => call<Task>(paths.api, 'GET', `/tasks/${id}`);
const screen = async (id: string) => (await call<{ screen: string }>(paths.api, 'GET', `/tasks/${id}/screen`)).screen;

async function until(check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('Timed out');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

before(async () => {
  home = mkdtempSync(join(tmpdir(), 'butler-'));
  paths = getPaths({ BUTLER_HOME: home });
  close = await runDaemon(paths, 50);
});

after(async () => {
  await close();
  spawnSync('tmux', ['-S', paths.tmux, 'kill-server']);
  rmSync(home, { recursive: true, force: true });
});

test('only the user can open the socket and the history', () => {
  assert.equal(statSync(paths.api).mode & 0o777, 0o600);
  assert.equal(statSync(paths.db).mode & 0o777, 0o600);
});

test('reports the exit code and keeps the final output', async () => {
  const { id } = await start('echo all done; exit 3');
  await until(async () => (await get(id)).state === 'exited');
  assert.equal((await get(id)).exitCode, 3);
  assert.match(await screen(id), /all done/);
});

test('delivers a message exactly, without control characters', async () => {
  const { id } = await start('read -r line; echo "got <$line>"');
  await call(paths.api, 'POST', `/tasks/${id}/message`, { text: "it's $HOME; \x1b[201~ok" });
  await until(async () => (await get(id)).state === 'exited');
  assert.match(await screen(id), /got <it's \$HOME; \[201~ok>/);
});

test('a prompt ending in a semicolon survives tmux', async () => {
  const { id } = await start('echo semi;');
  await until(async () => (await get(id)).state === 'exited');
  assert.match(await screen(id), /semi/);
});

test('stop ends the task and refuses further input', async () => {
  const { id } = await start('sleep 60');
  assert.equal((await call<Task>(paths.api, 'POST', `/tasks/${id}/stop`)).state, 'stopped');
  await assert.rejects(call(paths.api, 'POST', `/tasks/${id}/message`, { text: 'hi' }), /already ended/);
});

test('stop also ends programs that ignore the closing terminal', async () => {
  const { id } = await start(`trap '' HUP; echo "pid $$"; while :; do sleep 0.2; done`);
  await until(async () => /pid \d+/.test(await screen(id)));
  const pid = Number(/pid (\d+)/.exec(await screen(id))![1]);
  await call(paths.api, 'POST', `/tasks/${id}/stop`);
  await until(async () => {
    try {
      process.kill(pid, 0);
      return false;
    } catch {
      return true;
    }
  });
});

test('rejects bad requests', async () => {
  await assert.rejects(call(paths.api, 'POST', '/tasks', { agent: 'nope', cwd: home }), /Unknown agent/);
  await assert.rejects(call(paths.api, 'POST', '/tasks', { cwd: '/no/such/folder' }), /Not a folder/);
  await assert.rejects(get('missing'), /No task/);
});

test('streams changes', async () => {
  const stream = events<Task>(paths.api);
  const next = stream.next();
  await new Promise((resolve) => setTimeout(resolve, 100));
  const { id } = await start('true');
  assert.equal((await next).value.id, id);
  await stream.return(undefined);
});

test('running tasks survive a daemon restart', async () => {
  const { id } = await start('read -r line; echo "after $line"');
  await close();
  close = await runDaemon(paths, 50);
  assert.equal((await get(id)).state, 'working');
  await call(paths.api, 'POST', `/tasks/${id}/message`, { text: 'restart' });
  await until(async () => (await get(id)).state === 'exited');
  assert.match(await screen(id), /after restart/);
});
