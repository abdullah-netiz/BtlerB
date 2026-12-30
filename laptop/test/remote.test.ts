import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { type AddressInfo, connect as connectTcp, createServer as createTcp, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Client, type Credentials, type Event, fromPairingCode, pair, type Status } from '@butler/shared';
import { createRelay } from '../../relay/src/relay.ts';
import { call } from '../src/client.ts';
import { runDaemon } from '../src/daemon.ts';
import { getPaths, type Paths } from '../src/paths.ts';

const random = (n: number) => new Uint8Array(randomBytes(n));
let home: string;
let paths: Paths;
let relay: Server;
let relayUrl: string;
let close: () => Promise<void>;

async function until(check: () => unknown): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('Timed out');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

const newCode = async () => (await call<{ code: string }>(paths.api, 'POST', '/pair', { relay: relayUrl })).code;

async function connect(credentials: Credentials) {
  const events: Event[] = [];
  const statuses: Status[] = [];
  const client = new Client(credentials, { random, onEvent: (e) => events.push(e), onStatus: (s) => statuses.push(s) });
  await until(() => client.status !== 'connecting');
  return { client, events, statuses };
}

before(async () => {
  home = mkdtempSync(join(tmpdir(), 'butler-'));
  paths = getPaths({ BUTLER_HOME: home });
  relay = createRelay();
  await once(relay.listen(0, '127.0.0.1'), 'listening');
  relayUrl = `ws://127.0.0.1:${(relay.address() as AddressInfo).port}`;
  close = await runDaemon(paths, 50);
});

after(async () => {
  await close();
  relay.close();
  relay.closeAllConnections();
  spawnSync('tmux', ['-S', paths.tmux, 'kill-server']);
  rmSync(home, { recursive: true, force: true });
});

test('a phone pairs, runs a task, answers it and sees it end', async () => {
  const credentials = await pair(await newCode(), 'Pixel', random);
  const { client, events } = await connect(credentials);
  assert.equal(client.status, 'online');

  const task = await client.call('start', { agent: 'command', cwd: home, prompt: 'echo ready; read -r x; echo "got $x"' });
  await client.call('watch', { id: task.id });
  await until(() => events.some((e) => e.event === 'screen' && e.screen?.includes('ready')));
  await client.call('send', { id: task.id, text: 'from phone' });
  await until(() => events.some((e) => e.event === 'task' && e.task.state === 'exited'));
  await until(() => events.some((e) => e.event === 'screen' && e.screen?.includes('got from phone')));
  assert.equal((await client.call('list', {}))[0]!.id, task.id);
  assert.deepEqual(await client.call('clear', {}), []);
  assert.deepEqual(await client.call('watch', { id: null }), { screen: null, menu: null });
  client.close();
});

test('a pairing code works once and can do nothing but pair', async () => {
  const code = await newCode();
  const { client } = await connect(fromPairingCode(code));
  await assert.rejects(client.call('list', {}), /Not allowed/);
  client.close();
  await pair(code, 'First', random);
  await assert.rejects(pair(code, 'Second', random), /expired or was already used/);
});

test('a phone with the wrong key is refused', async () => {
  const credentials = await pair(await newCode(), 'Phone', random);
  const { client } = await connect({ ...credentials, key: Buffer.from(random(32)).toString('base64url') });
  assert.equal(client.status, 'rejected');
  client.close();
});

test('unpairing cuts a connected phone off at once', async () => {
  const credentials = await pair(await newCode(), 'Lost phone', random);
  const { client } = await connect(credentials);
  await call(paths.api, 'POST', `/phones/${credentials.id}/unpair`);
  await until(() => client.status === 'rejected');
  await assert.rejects(client.call('list', {}), /Not connected/);
  client.close();
  const status = JSON.stringify(await call(paths.api, 'GET', '/phones'));
  assert.ok(!status.includes('Lost phone'));
  assert.ok(!status.includes('"key"'), 'keys stay private');
});

test('bad requests get an error and keep the connection', async () => {
  const { client } = await connect(await pair(await newCode(), 'Phone', random));
  const raw = client.call.bind(client) as (method: string, params: unknown) => Promise<unknown>;
  await assert.rejects(raw('toString', {}), /Update Butler/);
  await assert.rejects(raw('stop', {}), /"id" must be text/);
  await assert.rejects(raw('press', { id: 'nope', key: 'Enter' }), /No task/);
  assert.equal(client.status, 'online');
  client.close();
});

test('lists folders without hidden ones', async () => {
  for (const name of ['zeta', 'alpha', '.secret']) mkdirSync(join(home, 'projects', name), { recursive: true });
  const { client } = await connect(await pair(await newCode(), 'Phone', random));
  const { folders, parent } = await client.call('folders', { path: join(home, 'projects') });
  assert.deepEqual(folders, ['alpha', 'zeta'].map((name) => join(home, 'projects', name)));
  assert.equal(parent, home);
  client.close();
});

test('the phone reconnects after the computer restarts', async () => {
  const { client, statuses } = await connect(await pair(await newCode(), 'Phone', random));
  await close();
  await until(() => client.status === 'computer-offline');
  close = await runDaemon(paths, 50);
  await until(() => client.status === 'online');
  await client.call('list', {});
  assert.ok(statuses.includes('computer-offline'));
  client.close();
});

test('the phone notices a connection that silently died', async () => {
  const credentials = await pair(await newCode(), 'Phone', random);
  // Wi-Fi loss closes nothing: both ends stay open, but no data arrives.
  const sockets: Socket[] = [];
  let frozen = false;
  const wifi = createTcp((phone) => {
    const upstream = connectTcp(Number(new URL(relayUrl).port), '127.0.0.1');
    sockets.push(phone, upstream);
    for (const [from, to] of [[phone, upstream], [upstream, phone]] as const) {
      from.on('data', (data) => !frozen && to.write(data));
      from.on('error', () => {});
    }
  });
  await once(wifi.listen(0, '127.0.0.1'), 'listening');
  const relay = `ws://127.0.0.1:${(wifi.address() as AddressInfo).port}`;
  const statuses: Status[] = [];
  const client = new Client({ ...credentials, relay }, { random, checkMs: 100, answerMs: 200, onStatus: (s) => statuses.push(s) });
  await until(() => client.status === 'online');
  frozen = true;
  await until(() => client.status !== 'online');
  frozen = false;
  await until(() => client.status === 'online');
  await client.call('list', {});
  client.close();
  for (const socket of sockets) socket.destroy();
  wifi.close();
});
