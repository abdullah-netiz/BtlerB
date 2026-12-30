import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Task } from '@butler/shared';
import QRCode from 'qrcode';
import { openBrowser } from './browser.ts';
import { call, events } from './client.ts';
import { runDaemon } from './daemon.ts';
import { getPaths } from './paths.ts';
import type { Remote } from './remote.ts';
import { disable, enable, publicAddress } from './service.ts';
import { APP_URL, doctor, setup } from './setup.ts';

const HELP = `butler - run and control coding agents on this computer

  butler setup                        get everything ready, step by step
  butler doctor                       find out what is wrong

  butler daemon                       run the service in this terminal
  butler autostart [options]          run it in the background, now and at every login
      --tailscale                     reachable from anywhere, at a permanent address
      --cloudflare                    the same without an account, but the address changes
  butler autostart off                undo that
  butler start [options] [prompt]     start an agent
      --agent claude|command          default: claude
      --dir <folder>                  default: current folder
  butler list                         show all tasks
  butler watch                        print changes as they happen
  butler show <id> [--lines n]        print the agent's screen, plus n older lines
  butler send <id> <message>          send a prompt or a reply
  butler key <id> <key>               press a key, such as Enter, Escape or 1
  butler stop <id>                    end a task
  butler attach <id>                  open it in this terminal (Ctrl-b d to leave)

  butler pair [--relay <address>]     show a code to connect a phone
                                      (default: this computer, or the last relay)
  butler phones                       list connected phones
  butler unpair <phone id>            remove a phone's access

  butler browser [address]            open the agents' browser, to sign in to websites`;

const qr = (text: string) => QRCode.toString(text, { type: 'terminal', small: true, errorCorrectionLevel: 'L' });

const line = (task: Task) =>
  [
    task.id,
    task.state.padEnd(11),
    task.agent.padEnd(8),
    (task.exitCode === null ? '' : `[exit ${task.exitCode}] `) +
      (task.detail || task.prompt).replace(/\s+/g, ' ').slice(0, 100),
  ].join('  ');

/** Runs inside the agent on every event, so it must stay silent and never fail. */
async function hook(id: string, socket: string): Promise<void> {
  try {
    let input = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) input += chunk;
    await call(socket, 'POST', `/tasks/${id}/event`, JSON.parse(input));
  } catch {
    // Butler may be restarting. The agent carries on regardless.
  }
}

async function main([name, ...args]: string[]): Promise<void> {
  if (name === 'hook') return hook(args[0]!, args[1]!);
  if (!name || name === 'help' || name === '--help') return console.log(HELP);
  if (name === 'version' || name === '--version') {
    return console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  }

  const paths = getPaths();
  const need = (value: string | undefined, what: string) => {
    if (!value) throw new Error(`Missing ${what}. See: butler help`);
    return value;
  };
  const taskPath = (action = '') => `/tasks/${encodeURIComponent(need(args[0], 'task id'))}${action}`;

  const showPairing = async (relay?: string) => {
    const pairing = await call<{ code: string; relay: string }>(paths.api, 'POST', '/pair', { relay: relay ?? (await publicAddress()) });
    console.log(await qr(pairing.code));
    console.log(`Scan this with the Butler app, or paste this code into it:\n\n${pairing.code}\n`);
    console.log(`Relay: ${pairing.relay}. The code works once, for 10 minutes.`);
    console.log('Whoever uses it can run anything on this computer as you, so keep it to yourself.');
  };

  switch (name) {
    case 'setup':
      console.log('\nSetting up Butler. It asks before it changes anything.\n');
      if (!(await setup(paths))) {
        process.exitCode = 1;
        return;
      }
      console.log(`\nThis computer is ready. Now your Android phone.\n\n1. Scan this with your phone's camera to download the app:\n\n${await qr(APP_URL)}\n   ${APP_URL}\n\n2. Open the app and tap "Scan the code". Then scan this one:\n`);
      return showPairing();
    case 'doctor':
      if (!(await doctor(paths))) process.exitCode = 1;
      return;
    case 'daemon': {
      const close = await runDaemon(paths);
      console.log(`Butler is running (${paths.api})`);
      for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        process.once(signal, () => void close().then(() => process.exit(0)));
      }
      return;
    }
    case 'autostart': {
      const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { tailscale: { type: 'boolean' }, cloudflare: { type: 'boolean' } } });
      if (positionals[0] === 'off') {
        disable();
        return console.log('Butler no longer starts by itself.');
      }
      if (positionals.length) throw new Error(`Unknown option "${positionals[0]}". See: butler help`);
      if (values.tailscale && values.cloudflare) throw new Error('Choose either --tailscale or --cloudflare');
      await enable(paths, values.tailscale ? 'tailscale' : values.cloudflare ? 'cloudflare' : 'none');
      return console.log('Butler now runs in the background and starts when you log in. Connect a phone with: butler pair');
    }
    case 'start': {
      const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: { agent: { type: 'string', default: 'claude' }, dir: { type: 'string', default: '.' } },
      });
      const body = { agent: values.agent, cwd: resolve(values.dir), prompt: positionals.join(' ') };
      return console.log(line(await call<Task>(paths.api, 'POST', '/tasks', body)));
    }
    case 'list': {
      const tasks = await call<Task[]>(paths.api, 'GET', '/tasks');
      return console.log(tasks.map(line).join('\n') || 'No tasks yet');
    }
    case 'watch':
      for await (const task of events<Task>(paths.api)) console.log(line(task));
      return;
    case 'show': {
      const { values } = parseArgs({ args: args.slice(1), options: { lines: { type: 'string', default: '0' } } });
      const path = taskPath(`/screen?scrollback=${encodeURIComponent(values.lines)}`);
      return console.log((await call<{ screen: string }>(paths.api, 'GET', path)).screen.trimEnd());
    }
    case 'send':
      await call(paths.api, 'POST', taskPath('/message'), { text: need(args.slice(1).join(' '), 'message') });
      return;
    case 'key':
      await call(paths.api, 'POST', taskPath('/key'), { key: need(args[1], 'key') });
      return;
    case 'stop':
      return console.log(line(await call<Task>(paths.api, 'POST', taskPath('/stop'))));
    case 'attach': {
      const id = (await call<Task>(paths.api, 'GET', taskPath())).id;
      const { TMUX: _, ...env } = process.env; // allow attaching from inside another tmux
      process.exitCode = spawnSync('tmux', ['-S', paths.tmux, 'attach', '-t', `=${id}`], { stdio: 'inherit', env }).status ?? 1;
      return;
    }
    case 'pair': {
      const { values } = parseArgs({ args, options: { relay: { type: 'string' } } });
      return showPairing(values.relay);
    }
    case 'phones': {
      const { relay, connected, devices } = await call<ReturnType<Remote['status']>>(paths.api, 'GET', '/phones');
      if (devices.length === 0) return console.log('No phones yet. Add one with: butler pair');
      console.log(`Relay ${relay}: ${connected ? 'connected' : 'not connected, retrying'}`);
      const seen = (time: number | null) => (time ? new Date(time).toLocaleString() : 'never');
      return console.log(devices.map(({ id, name, lastSeenAt }) => `${id}  ${name}  last seen ${seen(lastSeenAt)}`).join('\n'));
    }
    case 'browser':
      console.log('This is the browser your agents use. Sign in to the websites they need, then close the window.');
      return openBrowser(paths, args[0]);
    case 'unpair':
      await call(paths.api, 'POST', `/phones/${encodeURIComponent(need(args[0], 'phone id'))}/unpair`);
      return console.log('Removed. That phone can no longer connect.');
    default:
      throw new Error(`Unknown command "${name}". See: butler help`);
  }
}

main(process.argv.slice(2)).catch((error: NodeJS.ErrnoException) => {
  const down = error.code === 'ENOENT' || error.code === 'ECONNREFUSED';
  console.error(down ? 'Butler is not running. Start it with: butler daemon' : `Error: ${error.message}`);
  process.exitCode = 1;
});
