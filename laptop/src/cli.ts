import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { call, events } from './client.ts';
import { runDaemon } from './daemon.ts';
import { getPaths } from './paths.ts';
import type { Task } from './types.ts';

const HELP = `butler - run and control coding agents on this computer

  butler daemon                       run the background service
  butler start [options] [prompt]     start an agent
      --agent claude|command          default: claude
      --dir <folder>                  default: current folder
  butler list                         show all tasks
  butler watch                        print changes as they happen
  butler show <id> [--lines n]        print the agent's screen, plus n older lines
  butler send <id> <message>          send a prompt or a reply
  butler key <id> <key>               press a key, such as Enter, Escape or 1
  butler stop <id>                    end a task
  butler attach <id>                  open it in this terminal (Ctrl-b d to leave)`;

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

  const paths = getPaths();
  const need = (value: string | undefined, what: string) => {
    if (!value) throw new Error(`Missing ${what}. See: butler help`);
    return value;
  };
  const taskPath = (action = '') => `/tasks/${encodeURIComponent(need(args[0], 'task id'))}${action}`;

  switch (name) {
    case 'daemon': {
      const close = await runDaemon(paths);
      console.log(`Butler is running (${paths.api})`);
      for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        process.once(signal, () => void close().then(() => process.exit(0)));
      }
      return;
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
    default:
      throw new Error(`Unknown command "${name}". See: butler help`);
  }
}

main(process.argv.slice(2)).catch((error: NodeJS.ErrnoException) => {
  const down = error.code === 'ENOENT' || error.code === 'ECONNREFUSED';
  console.error(down ? 'Butler is not running. Start it with: butler daemon' : `Error: ${error.message}`);
  process.exitCode = 1;
});
