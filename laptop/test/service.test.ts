import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { funnelAddress, tunnelAddress, units } from '../src/service.ts';

test('only runs a relay and a tunnel when asked', () => {
  const base = { node: '/n/node', path: '/bin' };
  assert.deepEqual(Object.keys(units(base)), ['butler']);
  assert.deepEqual(Object.keys(units({ ...base, relay: true })), ['butler', 'butler-relay']);
  assert.deepEqual(Object.keys(units({ ...base, relay: true, cloudflared: '/c' })), ['butler', 'butler-relay', 'butler-tunnel']);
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

test('gives up an address that Cloudflare deleted', { timeout: 10_000 }, async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'butler-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const fake = join(folder, 'cloudflared');
  writeFileSync(fake, '#!/bin/sh\necho "Unauthorized: Tunnel not found" >&2\nexec sleep 60\n', { mode: 0o755 });
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/tunnel.ts', import.meta.url)), fake, '', ''], { stdio: 'ignore' });
  assert.equal(await new Promise((resolve) => child.on('close', resolve)), 1);
});

test('finds the Tailscale address only when it leads to the relay and is public', () => {
  const status = (port: number, open: boolean) =>
    JSON.stringify({
      Web: { 'pc.tail1.ts.net:443': { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } },
      AllowFunnel: { 'pc.tail1.ts.net:443': open },
    });
  assert.equal(funnelAddress(status(8787, true)), 'wss://pc.tail1.ts.net');
  assert.equal(funnelAddress(status(3000, true)), undefined);
  assert.equal(funnelAddress(status(8787, false)), undefined);
  assert.equal(funnelAddress('{}'), undefined);
});
