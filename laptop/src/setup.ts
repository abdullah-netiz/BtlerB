import { execFile, spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { styleText } from 'node:util';
import { BROWSERS, findProgram } from './browser.ts';
import { call } from './client.ts';
import type { Paths } from './paths.ts';
import { enable, isRunning, publicAddress, RELAY_PORT } from './service.ts';

export const APP_URL = 'https://github.com/abdullah-netiz/BtlerB/releases/latest/download/butler.apk';

interface Step {
  /** What is true once it is done. */
  done: string;
  why: string;
  /** Null when it is fine, or else what is wrong. */
  check(): Promise<string | null> | string | null;
  /** A shell command, which is shown to the user first, or an action of our own. */
  fix?: string | (() => Promise<void>);
  /** Butler works without it. */
  optional?: boolean;
}

const output = (program: string, ...args: string[]) =>
  new Promise<string | null>((resolve) => {
    execFile(program, args, { timeout: 15_000 }, (error, stdout) => resolve(error ? null : stdout));
  });

const json = async (program: string, ...args: string[]) => {
  try {
    return JSON.parse((await output(program, ...args)) ?? 'null');
  } catch {
    return null;
  }
};

const INSTALLERS = [
  ['dnf', 'sudo dnf install -y'],
  ['apt-get', 'sudo apt-get install -y'],
  ['pacman', 'sudo pacman -S --needed --noconfirm'],
  ['zypper', 'sudo zypper install -y'],
] as const;

export function installCommand(name: string, path?: string): string | undefined {
  const manager = INSTALLERS.find(([program]) => findProgram([program], path));
  return manager && `${manager[1]} ${name}`;
}

const hasBattery = () => {
  try {
    return readdirSync('/sys/class/power_supply').some((name) => name.startsWith('BAT'));
  } catch {
    return false;
  }
};

const LID = `sudo mkdir -p /etc/systemd/logind.conf.d && printf '[Login]\\nHandleLidSwitchExternalPower=ignore\\n' | sudo tee /etc/systemd/logind.conf.d/butler.conf >/dev/null && sudo systemctl reload systemd-logind`;

function steps(paths: Paths): Step[] {
  const user = userInfo().username;
  const tailscale = () => json('tailscale', 'status', '--json');
  return [
    {
      done: 'tmux is installed',
      why: 'Agents run inside it, so they keep going when you close the terminal.',
      check: () => (findProgram(['tmux']) ? null : 'tmux is missing'),
      fix: installCommand('tmux'),
    },
    {
      done: 'Claude Code is installed',
      why: 'It is the agent that does the work.',
      check: () => (findProgram(['claude']) ? null : 'Claude Code is missing'),
      fix: 'curl -fsSL https://claude.ai/install.sh | bash',
    },
    {
      done: 'Claude Code is signed in',
      why: 'Butler uses your own Claude account. It never sees your password.',
      check: async () => ((await json('claude', 'auth', 'status'))?.loggedIn ? null : 'Claude Code is not signed in'),
      fix: 'claude auth login',
    },
    {
      done: 'Tailscale is installed',
      why: 'It gives this computer a free address that your phone can reach from anywhere.',
      check: () => (findProgram(['tailscale']) ? null : 'Tailscale is missing'),
      fix: 'curl -fsSL https://tailscale.com/install.sh | sh',
    },
    {
      done: 'Tailscale is signed in',
      why: 'Open the link it shows. You can sign in with GitHub or Google.',
      check: async () => ((await tailscale())?.BackendState === 'Running' ? null : 'Tailscale is not signed in'),
      fix: `sudo tailscale up --operator=${user}`,
    },
    {
      done: 'Butler may manage Tailscale',
      why: 'Without this, every change would need your password.',
      check: async () => ((await json('tailscale', 'debug', 'prefs'))?.OperatorUser === user ? null : 'Tailscale only listens to root'),
      fix: `sudo tailscale set --operator=${user}`,
    },
    {
      done: 'Your phone can reach this computer from anywhere',
      why: 'If it shows a link, open it and turn on Funnel. Setup goes on by itself afterwards.',
      check: async () => ((await publicAddress()) ? null : 'There is no public address yet'),
      fix: `tailscale funnel --bg ${RELAY_PORT}`,
    },
    {
      done: 'Butler runs in the background',
      why: 'It starts by itself every time you log in.',
      check: async () => {
        if (!isRunning()) return 'Butler is not running in the background';
        return (await call(paths.api, 'GET', '/tasks').then(() => true, () => false)) ? null : 'Butler does not answer. See: journalctl --user -u butler';
      },
      fix: () => enable(paths, 'tailscale'),
    },
    {
      done: 'This laptop stays awake when you close the lid',
      why: 'A sleeping laptop cannot work for you. This only applies while it is plugged in.',
      optional: true,
      check: async () => {
        if (!hasBattery()) return null;
        const lid = await output('busctl', 'get-property', 'org.freedesktop.login1', '/org/freedesktop/login1', 'org.freedesktop.login1.Manager', 'HandleLidSwitchExternalPower');
        return lid === null || lid.includes('"ignore"') ? null : 'Closing the lid puts this laptop to sleep';
      },
      fix: LID,
    },
    {
      done: 'The address does not expire',
      why: 'Open https://login.tailscale.com/admin/machines, click ⋯ next to this computer and choose “Disable key expiry”.',
      optional: true,
      check: async () => {
        const expiry = (await tailscale())?.Self?.KeyExpiry;
        return expiry ? `Your Tailscale sign-in ends on ${new Date(expiry).toLocaleDateString()}` : null;
      },
    },
    {
      done: 'Agents can use a browser',
      why: 'Install Google Chrome or Chromium if you want agents to use websites.',
      optional: true,
      check: () => (findProgram(BROWSERS) ? null : 'No Chrome or Chromium'),
    },
  ];
}

const good = (text: string) => console.log(`  ${styleText('green', '✓')} ${text}`);
const bad = (text: string, optional?: boolean) => console.log(`  ${optional ? styleText('yellow', '!') : styleText('red', '✗')} ${text}`);
const note = (text: string) => console.log(`    ${styleText('dim', text)}`);

/** Checks everything. Returns whether Butler can work. */
export async function doctor(paths: Paths): Promise<boolean> {
  let healthy = true;
  for (const { done, why, check, fix, optional } of steps(paths)) {
    const problem = await check();
    if (!problem) {
      good(done);
      continue;
    }
    if (!optional) healthy = false;
    bad(problem, optional);
    note(typeof fix === 'string' ? `Fix: ${fix}` : fix ? 'Fix: butler setup' : why);
  }
  const relay = await publicAddress();
  if (relay && healthy) {
    const answer = await fetch(`${relay.replace('wss:', 'https:')}/health`, { signal: AbortSignal.timeout(15_000) }).then((r) => r.ok, () => false);
    if (answer) good(`${relay} answers`);
    else {
      healthy = false;
      bad(`${relay} does not answer`);
      note('A new address can take 10 minutes to work.');
    }
  }
  return healthy;
}

const shell = (command: string) =>
  new Promise<void>((resolve) => {
    spawn('bash', ['-c', command], { stdio: 'inherit' }).on('close', () => resolve()).on('error', () => resolve());
  });

async function confirm(question: string): Promise<boolean> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return !/^n/i.test((await terminal.question(question)).trim());
  } finally {
    terminal.close();
  }
}

/** Walks through every step, fixing what is missing after asking. Returns whether Butler is ready. */
export async function setup(paths: Paths): Promise<boolean> {
  // Installers put programs here, which is often not in the PATH until the next login.
  const local = join(homedir(), '.local/bin');
  if (!process.env.PATH?.split(delimiter).includes(local)) process.env.PATH = `${local}${delimiter}${process.env.PATH ?? ''}`;

  for (const { done, why, check, fix, optional } of steps(paths)) {
    let problem = await check();
    if (problem) {
      console.log();
      bad(problem, optional);
      note(why);
      if (typeof fix === 'string') {
        note(`$ ${fix}`);
        if (await confirm('    Run this now? [Y/n] ')) await shell(fix);
      } else if (fix) {
        await fix();
      }
      if (fix) problem = await check();
    }
    if (!problem) good(done);
    else if (!optional) {
      console.log(`\n  Not ready yet: ${problem}.\n  Fix that, then run "butler setup" again. It continues where it stopped.\n`);
      return false;
    }
  }
  return true;
}
