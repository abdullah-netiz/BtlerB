import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Task } from '@butler/shared';
import { call } from '../src/client.ts';
import { getPaths } from '../src/paths.ts';
import { funnelAddress, tunnelAddress, units } from '../src/service.ts';

test('only runs a relay and a tunnel when asked', () => {
  const base = { node: '/n/node', path: '/bin' };
  assert.deepEqual(Object.keys(units(base)), ['butler']);
  assert.deepEqual(Object.keys(units({ ...base, relay: true })), ['butler', 'butler-relay']);
  assert.deepEqual(Object.keys(units({ ...base, relay: true, cloudflared: '/c' })), ['butler', 'butler-relay', 'butler-tunnel']);
});

test('starts at login on a desktop, and with the computer on a server', () => {
  const base = { node: '/n/node', path: '/bin' };
  assert.match(units(base).butler!, /^WantedBy=graphical-session.target$/m);
  assert.match(units({ ...base, headless: true }).butler!, /^WantedBy=default.target$/m);
});

test('the relay serves this computer only', () => {
  assert.match(units({ node: '/n', path: '/bin', relay: true, room: 'abc' })['butler-relay']!, /^Environment=PORT=8787 ROOM=abc$/m);
});

// tmux ends its terminals together with the service that started it, unless it is told otherwise.
const systemd = spawnSync('systemctl', ['--user', 'is-system-running']).stdout?.toString().trim();
test('agents survive when the service restarts', { skip: !/running|degraded/.test(systemd ?? '') && 'needs systemd' }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'butler-'));
  const paths = getPaths({ BUTLER_HOME: home });
  const name = `butler-test-${process.pid}`;
  const systemctl = (...args: string[]) => spawnSync('systemctl', ['--user', ...args]);
  t.after(() => {
    systemctl('stop', name);
    spawnSync('tmux', ['-S', paths.tmux, 'kill-server']);
    rmSync(home, { recursive: true, force: true });
  });
  const bin = fileURLToPath(new URL('../bin/butler.mjs', import.meta.url));
  const started = spawnSync('systemd-run', ['--user', '--quiet', `--unit=${name}`, '--property=Restart=always', `--setenv=BUTLER_HOME=${home}`, `--setenv=PATH=${process.env.PATH}`, process.execPath, bin, 'daemon']);
  assert.equal(started.status, 0, started.stderr.toString());
  const list = async (): Promise<Task[]> => {
    for (let i = 0; ; i++) {
      try {
        return await call<Task[]>(paths.api, 'GET', '/tasks');
      } catch (error) {
        if (i === 50) throw error;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
  };
  await list();
  const { id } = await call<Task>(paths.api, 'POST', '/tasks', { agent: 'command', cwd: home, prompt: 'read -r x; echo "got $x"; sleep 60' });
  systemctl('restart', name);
  await list();
  await new Promise((resolve) => setTimeout(resolve, 1500)); // long enough for a poll to see it is gone
  assert.equal((await list())[0]?.state, 'working');
  await call(paths.api, 'POST', `/tasks/${id}/message`, { text: 'hello' });
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.match((await call<{ screen: string }>(paths.api, 'GET', `/tasks/${id}/screen`)).screen, /got hello/);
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
