import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { tunnelAddress, units } from '../src/service.ts';

test('only runs a relay and a tunnel when asked', () => {
  const base = { node: '/n/node', path: '/bin' };
  assert.deepEqual(Object.keys(units(base)), ['butler']);
  assert.deepEqual(Object.keys(units({ ...base, cloudflared: '/c' })), ['butler', 'butler-relay', 'butler-tunnel']);
});

test('restarting the service leaves the agents alone', () => {
  assert.match(units({ node: '/n', path: '/bin' }).butler!, /^KillMode=process$/m);
});

test('escapes paths for systemd', () => {
  const { butler } = units({ node: '/a "b"/$c/100%/node', path: '/my $x/100%' });
  assert.ok(butler!.includes(String.raw`ExecStart="/a \"b\"/$$c/100%%/node" "`));
  assert.ok(butler!.includes('Environment="PATH=/my $x/100%%"'));
});

test('reads the tunnel address, and copes without a tunnel', async () => {
  const server = createServer((_, res) => res.end('{"hostname":"a-b.trycloudflare.com"}'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const status = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  assert.equal(await tunnelAddress(status), 'wss://a-b.trycloudflare.com');
  await new Promise((resolve) => server.close(resolve));
  assert.equal(await tunnelAddress(status), undefined);
});
