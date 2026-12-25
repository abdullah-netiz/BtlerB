import { execFile, spawn } from 'node:child_process';

export interface PaneStatus {
  dead: boolean;
  exitCode: number | null;
}

export const KEYS = [
  'Enter', 'Escape', 'Up', 'Down', 'Left', 'Right', 'Tab', 'BTab', 'Space', 'BSpace', 'C-c',
  '1', '2', '3', '4', '5', '6', '7', '8', '9', 'y', 'n',
] as const;
export type Key = (typeof KEYS)[number];

// Set by a Claude Code session that happens to launch the daemon. Agents must not inherit them.
const LEAKY_ENV = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'TMUX', 'TMUX_PANE'];

/** Each tmux pane leads its own process session, named after its first process. */
function sessionPids(leader: string): Promise<number[]> {
  return new Promise((resolve, reject) => {
    execFile('ps', ['-s', leader, '-o', 'pid='], (error, stdout) => {
      // ps exits with 1 when nothing matches.
      if (error && error.code !== 1) reject(error);
      else resolve(stdout.split('\n').filter((line) => line.trim()).map(Number));
    });
  });
}

/** Terminals on Butler's own tmux server, apart from the user's sessions and config. */
export class Tmux {
  readonly socket: string;
  constructor(socket: string) {
    this.socket = socket;
  }

  async start(name: string, cwd: string, argv: string[]): Promise<void> {
    await this.run([
      'start-server', ';',
      // Keep the terminal after exit so the final output and exit code can be read.
      'set-option', '-g', 'remain-on-exit', 'on', ';',
      // Its default notice scrolls the first line of output off the screen.
      'set-option', '-g', 'remain-on-exit-format', '', ';',
      'set-option', '-g', 'history-limit', '10000', ';',
      'new-session', '-d', '-s', name, '-x', '100', '-y', '40', '-c', cwd, '--',
      // tmux treats a trailing ';' in an argument as a command separator.
      ...argv.map((arg) => arg.replace(/;$/, '\\;')),
    ]);
  }

  async statuses(): Promise<Map<string, PaneStatus>> {
    const result = new Map<string, PaneStatus>();
    let out: string;
    try {
      out = await this.run(['list-panes', '-a', '-F', '#{session_name}|#{pane_dead}|#{pane_dead_status}']);
    } catch (error) {
      if (/no server running|error connecting|no sessions/i.test(String(error))) return result;
      throw error;
    }
    for (const line of out.split('\n').filter(Boolean)) {
      const [name = '', dead, code] = line.split('|');
      result.set(name, { dead: dead === '1', exitCode: code ? Number(code) : null });
    }
    return result;
  }

  screen(name: string, scrollback = 0): Promise<string> {
    return this.run(['capture-pane', '-p', '-J', '-t', `=${name}:`, '-S', String(-scrollback)]);
  }

  async type(name: string, text: string): Promise<void> {
    // Control characters could end the bracketed paste early and act as key presses.
    const safe = text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
    const buffer = `butler-${name}`;
    await this.run(['load-buffer', '-b', buffer, '-'], safe);
    await this.run(['paste-buffer', '-p', '-d', '-b', buffer, '-t', `=${name}:`]);
    // Agents need a moment to take in a paste, or Enter becomes part of it.
    await new Promise((resolve) => setTimeout(resolve, 200));
    await this.press(name, 'Enter');
  }

  async press(name: string, key: Key): Promise<void> {
    await this.run(['send-keys', '-t', `=${name}:`, key]);
  }

  /** Resolves once everything the task started in its terminal is gone. */
  async kill(name: string): Promise<void> {
    const leader = (await this.run(['display-message', '-p', '-t', `=${name}:`, '#{pane_pid}'])).trim();
    await this.run(['kill-session', '-t', `=${name}`]);
    if (!/^[1-9]\d*$/.test(leader)) return;
    // Closing the terminal only asks programs to quit. Give them 3 seconds, then force it.
    for (let i = 0; i < 30; i++) {
      if ((await sessionPids(leader)).length === 0) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    for (const pid of await sessionPids(leader)) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // It quit in the meantime.
      }
    }
  }

  private run(args: string[], input = ''): Promise<string> {
    const env = { ...process.env };
    for (const key of LEAKY_ENV) delete env[key];
    return new Promise((resolve, reject) => {
      const child = spawn('tmux', ['-S', this.socket, '-f', '/dev/null', ...args], { env });
      let out = '';
      let err = '';
      child.stdout.setEncoding('utf8').on('data', (chunk) => (out += chunk));
      child.stderr.setEncoding('utf8').on('data', (chunk) => (err += chunk));
      child.stdin.on('error', () => {}); // tmux may exit without reading its input
      child.on('error', reject);
      child.on('close', (code) =>
        code === 0 ? resolve(out) : reject(new Error(`tmux: ${err.trim() || `exit code ${code}`}`)),
      );
      child.stdin.end(input);
    });
  }
}
