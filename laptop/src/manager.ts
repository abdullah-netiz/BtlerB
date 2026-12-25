import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { isFinished, type Key, KEYS, type Task } from '@butler/shared';
import type { Launch } from './agents/agent.ts';
import { getAgent } from './agents/index.ts';
import type { Store } from './store.ts';
import type { Tmux } from './tmux.ts';
import { UserError } from './types.ts';

/** Owns the task lifecycle. Emits 'task' with the new Task on every change. */
export class Manager extends EventEmitter<{ task: [Task] }> {
  private readonly store: Store;
  private readonly tmux: Tmux;
  private readonly launch: (taskId: string) => Launch;
  private readonly startupMs: number;

  constructor(store: Store, tmux: Tmux, launch: (taskId: string) => Launch, startupMs = 8000) {
    super();
    this.store = store;
    this.tmux = tmux;
    this.launch = launch;
    this.startupMs = startupMs;
  }

  list(): Task[] {
    return this.store.list();
  }

  get(id: string): Task {
    const task = this.store.get(id);
    if (!task) throw new UserError(`No task "${id}"`, 404);
    return task;
  }

  async start(input: { agent: string; prompt: string; cwd: string }): Promise<Task> {
    const agent = getAgent(input.agent);
    if (!isAbsolute(input.cwd) || !statSync(input.cwd, { throwIfNoEntry: false })?.isDirectory()) {
      throw new UserError(`Not a folder: ${input.cwd}`);
    }
    const now = Date.now();
    const task: Task = {
      id: randomBytes(4).toString('hex'),
      ...input,
      state: agent.initialState,
      detail: '',
      exitCode: null,
      createdAt: now,
      updatedAt: now,
    };
    // Saved first, because the agent can report an event before tmux returns.
    this.store.save(task);
    try {
      await this.tmux.start(task.id, task.cwd, agent.command(task.prompt, this.launch(task.id)));
    } catch (error) {
      this.update(task.id, { state: 'stopped', detail: `Could not start: ${(error as Error).message}` });
      throw error;
    }
    const started = this.get(task.id);
    this.emit('task', started);
    return started;
  }

  async screen(id: string, scrollback = 0): Promise<string> {
    this.get(id);
    if (!(await this.tmux.statuses()).has(id)) throw new UserError('This task has no terminal any more', 409);
    return this.tmux.screen(id, scrollback);
  }

  async send(id: string, text: string): Promise<void> {
    this.requireRunning(id);
    if (!text.trim()) throw new UserError('The message is empty');
    await this.tmux.type(id, text);
  }

  async press(id: string, key: string): Promise<void> {
    this.requireRunning(id);
    if (!KEYS.includes(key as Key)) throw new UserError(`Unsupported key "${key}". Use: ${KEYS.join(', ')}`);
    await this.tmux.press(id, key as Key);
  }

  async stop(id: string): Promise<Task> {
    this.requireRunning(id);
    // Updated first, so that a poll during the kill does not report it as lost.
    const task = this.update(id, { state: 'stopped', detail: 'Stopped by you' });
    if ((await this.tmux.statuses()).has(id)) await this.tmux.kill(id);
    return task;
  }

  handleEvent(id: string, event: Record<string, unknown>): void {
    const task = this.get(id);
    if (isFinished(task.state)) return;
    const change = getAgent(task.agent).onEvent?.(event, task.prompt);
    if (change) this.update(id, { state: change.state, detail: change.detail ?? task.detail });
  }

  /** Notices agents that ended. Also picks up tasks from before a daemon restart. */
  async poll(): Promise<void> {
    // Read before asking tmux: a task added in between would look as if it had vanished.
    const running = this.store.list().filter((task) => !isFinished(task.state));
    if (running.length === 0) return;
    const statuses = await this.tmux.statuses();
    for (const { id, createdAt } of running) {
      if (isFinished(this.get(id).state)) continue;
      const status = statuses.get(id);
      if (status?.dead) {
        this.update(id, { state: 'exited', exitCode: status.exitCode });
      } else if (!status && Date.now() - createdAt > 5000) {
        this.update(id, { state: 'stopped', detail: 'Its terminal closed' });
      } else if (this.get(id).state === 'starting' && Date.now() - createdAt > this.startupMs) {
        // Agents can ask something before they report events, such as whether to trust the folder.
        this.update(id, { state: 'needs_input', detail: 'Waiting at startup. Check its screen.' });
      }
    }
  }

  private requireRunning(id: string): void {
    if (isFinished(this.get(id).state)) throw new UserError('This task has already ended', 409);
  }

  private update(id: string, change: Partial<Pick<Task, 'state' | 'detail' | 'exitCode'>>): Task {
    const task = { ...this.get(id), ...change, updatedAt: Date.now() };
    this.store.save(task);
    this.emit('task', task);
    return task;
  }
}
