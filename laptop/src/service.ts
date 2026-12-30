import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findProgram } from './browser.ts';
import { call } from './client.ts';
import type { Paths } from './paths.ts';
import { UserError } from './types.ts';

export const RELAY_PORT = 8787;
const TUNNEL_STATUS = '127.0.0.1:20241';
const NAMES = ['butler', 'butler-relay', 'butler-tunnel'] as const;
type Name = (typeof NAMES)[number];

export interface Programs {
  node: string;
  path: string;
  /** Also run a relay on this computer. */
  relay?: boolean;
  /** The only computer that relay serves. */
  room?: string;
  /** Set to give that relay a temporary public address. */
  cloudflared?: string;
  /** For a computer without a desktop: start with the computer, not when the user logs in. */
  headless?: boolean;
}

const DESKTOP = 'graphical-session.target';

// systemd gives % a meaning everywhere, and $ a meaning in commands.
const quote = (value: string) => `"${value.replace(/[\\"]/g, '\\$&').replaceAll('%', '%%')}"`;
const command = (...argv: string[]) => argv.map((arg) => quote(arg).replaceAll('$', '$$$$')).join(' ');
const file = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

function unit(description: string, target: string, service: string[]): string {
  return `[Unit]
Description=${description}
${target === DESKTOP ? `After=${target}\n` : ''}StartLimitIntervalSec=0

[Service]
${service.join('\n')}
Restart=always

[Install]
WantedBy=${target}
`;
}

/** The systemd services that keep Butler running, by name. */
export function units({ node, path, relay, room, cloudflared, headless }: Programs): Partial<Record<Name, string>> {
  const target = headless ? 'default.target' : DESKTOP;
  const butler = unit('Butler', target, [
    `ExecStart=${command(node, file('../bin/butler.mjs'), 'daemon')}`,
    // Agents need the programs that the user's terminal finds.
    `Environment=${quote(`PATH=${path}`)}`,
    'RestartSec=3',
  ]);
  if (!relay) return { butler };
  const services = {
    butler,
    'butler-relay': unit('Butler relay', target, [
      `ExecStart=${command(node, file('../../relay/src/main.ts'))}`,
      `Environment=PORT=${RELAY_PORT}${room ? ` ROOM=${room}` : ''}`,
      'RestartSec=3',
    ]),
  };
  if (!cloudflared) return services;
  return {
    ...services,
    'butler-tunnel': unit('Butler tunnel', target, [
      `ExecStart=${command(node, file('./tunnel.ts'), cloudflared, TUNNEL_STATUS, `http://127.0.0.1:${RELAY_PORT}`)}`,
      'RestartSec=15',
    ]),
  };
}

const folder = () => join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'systemd/user');

function systemctl(...args: string[]): void {
  try {
    execFileSync('systemctl', ['--user', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (error) {
    throw new UserError(`systemctl ${args[0]} failed: ${String((error as { stderr?: Buffer }).stderr ?? error).trim()}`);
  }
}

function remove(name: Name): void {
  try {
    systemctl('disable', '--now', `${name}.service`);
  } catch {
    // It was not installed.
  }
  rmSync(join(folder(), `${name}.service`), { force: true });
}

function tailscale(...args: string[]): string {
  try {
    return execFileSync('tailscale', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20_000 });
  } catch (error) {
    // When Funnel is off for the account, it prints where to turn it on and waits.
    const { stdout, stderr, message } = error as Error & { stdout?: string; stderr?: string };
    throw new UserError(`Tailscale: ${`${stdout ?? ''}${stderr ?? ''}`.trim() || message}`);
  }
}

/** How phones reach this computer: a permanent address, a temporary one, or a relay elsewhere. */
export type Access = 'tailscale' | 'cloudflare' | 'none';

const runs = (name: string) => {
  try {
    systemctl('is-active', name);
    return true;
  } catch {
    return false;
  }
};

export const isRunning = () => runs('butler.service');

/** Starts Butler now and at every login. Running agents carry on. */
export async function enable(paths: Paths, access: Access): Promise<void> {
  const cloudflared = access === 'cloudflare' ? findProgram(['cloudflared']) : undefined;
  if (access === 'cloudflare' && !cloudflared) throw new UserError('Install cloudflared first: https://github.com/cloudflare/cloudflared/releases');
  // Tailscale remembers this across restarts.
  if (access === 'tailscale') tailscale('funnel', '--bg', String(RELAY_PORT));
  else closeFunnel();

  const headless = !runs(DESKTOP);
  const programs = { node: process.execPath, path: process.env.PATH ?? '', headless };
  mkdirSync(folder(), { recursive: true });
  const install = (wanted: ReturnType<typeof units>) => {
    const names = Object.keys(wanted).map((name) => `${name}.service`);
    for (const [name, text] of Object.entries(wanted)) writeFileSync(join(folder(), `${name}.service`), text);
    systemctl('daemon-reload');
    systemctl('reenable', ...names);
    systemctl('restart', ...names); // also after an update
  };
  if (!isRunning() && (await call(paths.api, 'GET', '/tasks').then(() => true, () => false))) {
    throw new UserError('Butler is already running in a terminal. Stop it there with Ctrl-C, then try again.');
  }
  install(units(programs));
  if (access !== 'none') {
    const { butler: _, ...rest } = units({ ...programs, relay: true, room: await room(paths), cloudflared });
    install(rest);
  }
  const wanted = access === 'none' ? 1 : cloudflared ? 3 : 2;
  NAMES.slice(wanted).forEach(remove);
  if (headless) {
    try {
      execFileSync('loginctl', ['enable-linger'], { stdio: 'ignore' });
    } catch {
      console.error('Butler stops when you log out. To prevent that, run: sudo loginctl enable-linger $USER');
    }
  }
}

/** Asks Butler which computer the relay should serve, once it is up. */
async function room(paths: Paths): Promise<string> {
  for (let i = 0; ; i++) {
    try {
      return (await call<{ room: string }>(paths.api, 'GET', '/phones')).room;
    } catch {
      if (i === 50) throw new UserError('Butler did not start. See: journalctl --user -u butler', 503);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

/** Stops Butler and removes its services. Running agents carry on. */
export function disable(): void {
  closeFunnel();
  NAMES.forEach(remove);
  systemctl('daemon-reload');
}

/** Reads `tailscale funnel status --json`. Ignores addresses that lead to other programs. */
export function funnelAddress(json: string): string | undefined {
  const { Web, AllowFunnel } = JSON.parse(json) as {
    Web?: Record<string, { Handlers?: Record<string, { Proxy?: string }> }>;
    AllowFunnel?: Record<string, boolean>;
  };
  const host = Object.entries(Web ?? {}).find(
    ([name, { Handlers }]) => name.endsWith(':443') && AllowFunnel?.[name] && Handlers?.['/']?.Proxy === `http://127.0.0.1:${RELAY_PORT}`,
  )?.[0];
  return host && `wss://${host.slice(0, -':443'.length)}`;
}

function tailscaleAddress(): string | undefined {
  try {
    return funnelAddress(tailscale('funnel', 'status', '--json'));
  } catch {
    return undefined; // Not installed, or not signed in.
  }
}

function closeFunnel(): void {
  if (tailscaleAddress()) tailscale('funnel', '--https=443', 'off');
}

/** This computer's public address, or undefined when it has none. */
export const publicAddress = async () => tailscaleAddress() ?? (await tunnelAddress());

/** The Cloudflare tunnel's current address, or undefined when it is not running. */
export async function tunnelAddress(status = TUNNEL_STATUS): Promise<string | undefined> {
  try {
    const response = await fetch(`http://${status}/quicktunnel`, { signal: AbortSignal.timeout(2000) });
    const { hostname } = (await response.json()) as { hostname?: string };
    return hostname ? `wss://${hostname}` : undefined;
  } catch {
    return undefined;
  }
}
