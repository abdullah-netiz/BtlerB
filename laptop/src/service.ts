import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findProgram } from './browser.ts';
import { UserError } from './types.ts';

const RELAY_PORT = 8787;
const TUNNEL_STATUS = '127.0.0.1:20241';
const NAMES = ['butler', 'butler-relay', 'butler-tunnel'] as const;
type Name = (typeof NAMES)[number];

export interface Programs {
  node: string;
  path: string;
  /** Set to also run a relay here and give it a temporary public address. */
  cloudflared?: string;
}

// systemd gives % a meaning everywhere, and $ a meaning in commands.
const quote = (value: string) => `"${value.replace(/[\\"]/g, '\\$&').replaceAll('%', '%%')}"`;
const command = (...argv: string[]) => argv.map((arg) => quote(arg).replaceAll('$', '$$$$')).join(' ');
const file = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

function unit(description: string, service: string[]): string {
  return `[Unit]
Description=${description}
After=graphical-session.target
StartLimitIntervalSec=0

[Service]
${service.join('\n')}
Restart=always

[Install]
WantedBy=graphical-session.target
`;
}

/** The systemd services that keep Butler running, by name. */
export function units({ node, path, cloudflared }: Programs): Partial<Record<Name, string>> {
  const butler = unit('Butler', [
    `ExecStart=${command(node, file('../bin/butler.mjs'), 'daemon')}`,
    // Agents need the programs that the user's terminal finds.
    `Environment=${quote(`PATH=${path}`)}`,
    // Agents run inside this service. They must outlive a restart, and one of them
    // running out of memory must not end the rest.
    'KillMode=process',
    'OOMPolicy=continue',
    'RestartSec=3',
  ]);
  if (!cloudflared) return { butler };
  return {
    butler,
    'butler-relay': unit('Butler relay', [
      `ExecStart=${command(node, file('../../relay/src/main.ts'))}`,
      `Environment=PORT=${RELAY_PORT}`,
      'RestartSec=3',
    ]),
    'butler-tunnel': unit('Butler tunnel', [
      // A new process gets a new address, which cuts off the phones. So keep retrying
      // through an internet outage (about 15 minutes) before giving up.
      `ExecStart=${command(cloudflared, 'tunnel', '--no-autoupdate', '--retries', '10', '--metrics', TUNNEL_STATUS, '--url', `http://127.0.0.1:${RELAY_PORT}`)}`,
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

/** Starts Butler now and at every login. */
export function enable(tunnel: boolean): void {
  const cloudflared = tunnel ? findProgram(['cloudflared']) : undefined;
  if (tunnel && !cloudflared) throw new UserError('Install cloudflared first: https://github.com/cloudflare/cloudflared/releases');
  const wanted = units({ node: process.execPath, path: process.env.PATH ?? '', cloudflared });
  mkdirSync(folder(), { recursive: true });
  for (const [name, text] of Object.entries(wanted)) writeFileSync(join(folder(), `${name}.service`), text);
  systemctl('daemon-reload');
  systemctl('enable', '--now', ...Object.keys(wanted).map((name) => `${name}.service`));
}

/** Stops Butler and removes its services. Running agents carry on. */
export function disable(): void {
  for (const name of NAMES) {
    try {
      systemctl('disable', '--now', `${name}.service`);
    } catch {
      // It was not installed.
    }
    rmSync(join(folder(), `${name}.service`), { force: true });
  }
  systemctl('daemon-reload');
}

/** The tunnel's current public address, or undefined when no tunnel is running. */
export async function tunnelAddress(status = TUNNEL_STATUS): Promise<string | undefined> {
  try {
    const response = await fetch(`http://${status}/quicktunnel`, { signal: AbortSignal.timeout(2000) });
    const { hostname } = (await response.json()) as { hostname?: string };
    return hostname ? `wss://${hostname}` : undefined;
  } catch {
    return undefined;
  }
}
