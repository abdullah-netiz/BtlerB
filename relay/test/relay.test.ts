import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { CLOSE, roomFor } from '@butler/shared';
import { WebSocket } from 'ws';
import { createRelay } from '../src/relay.ts';

const server = createRelay({ greetingMs: 200 });
let url: string;
before(async () => {
  await once(server.listen(0, '127.0.0.1'), 'listening');
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.close();
  server.closeAllConnections();
});

async function open(greeting: unknown) {
  const socket = new WebSocket(url);
  const inbox: string[] = [];
  let wake = () => {};
  socket.on('message', (data) => (inbox.push(data.toString()), wake()));
  const closed = once(socket, 'close').then(([code]) => code as number);
  await once(socket, 'open');
  if (greeting !== undefined) socket.send(typeof greeting === 'string' ? greeting : JSON.stringify(greeting));
  const next = async () => {
    while (inbox.length === 0) await new Promise<void>((resolve) => (wake = resolve));
    return inbox.shift()!;
  };
  return { socket, next, closed, send: (message: unknown) => socket.send(JSON.stringify(message)) };
}

const token = (name: string) => name.padEnd(32, '-');

test('carries messages both ways and reports a phone leaving', async () => {
  const host = await open({ host: token('a') });
  assert.deepEqual(JSON.parse(await host.next()), { t: 'ready' });
  const phone = await open({ room: roomFor(token('a')) });
  const { t, c } = JSON.parse(await host.next());
  assert.equal(t, 'open');
  phone.socket.send('secret text');
  assert.deepEqual(JSON.parse(await host.next()), { t: 'data', c, d: 'secret text' });
  host.send({ t: 'data', c, d: 'reply' });
  assert.equal(await phone.next(), 'reply');
  phone.socket.close();
  assert.deepEqual(JSON.parse(await host.next()), { t: 'close', c });
  host.socket.close();
});

test('a computer cannot reach the phones of another', async () => {
  const a = await open({ host: token('b1') });
  const b = await open({ host: token('b2') });
  await Promise.all([a.next(), b.next()]);
  const phone = await open({ room: roomFor(token('b1')) });
  const { c } = JSON.parse(await a.next());
  b.send({ t: 'data', c, d: 'intruder' });
  b.send({ t: 'close', c });
  await new Promise((resolve) => setTimeout(resolve, 50));
  a.send({ t: 'data', c, d: 'owner' });
  assert.equal(await phone.next(), 'owner');
  a.socket.close();
  assert.equal(await phone.closed, CLOSE.computerOffline);
  b.socket.close();
});

test('refuses phones without a computer, bad greetings and silence', async () => {
  assert.equal(await (await open({ room: 'nobody' })).closed, CLOSE.computerOffline);
  for (const bad of ['not json', 'null', { host: 'short' }, undefined]) {
    assert.equal(await (await open(bad)).closed, CLOSE.badRequest);
  }
});

test('a private relay turns other computers away', async () => {
  const mine = createRelay({ room: roomFor(token('mine')) });
  await once(mine.listen(0, '127.0.0.1'), 'listening');
  const shared = url;
  url = `ws://127.0.0.1:${(mine.address() as AddressInfo).port}`;
  const other = await open({ host: token('other') });
  assert.equal(await other.closed, CLOSE.rejected);
  const owner = await open({ host: token('mine') });
  assert.deepEqual(JSON.parse(await owner.next()), { t: 'ready' });
  owner.socket.close();
  mine.close();
  url = shared;
});

test('a returning computer replaces its old connection', async () => {
  const old = await open({ host: token('d') });
  await old.next();
  const fresh = await open({ host: token('d') });
  assert.equal(await old.closed, CLOSE.replaced);
  await fresh.next();
  await open({ room: roomFor(token('d')) });
  assert.equal(JSON.parse(await fresh.next()).t, 'open');
  fresh.socket.close();
});
