import type { Menu, TaskState } from '@butler/shared';
import type { BrowserTools } from '../browser.ts';

export interface StateUpdate {
  state: TaskState;
  detail?: string;
}

export interface Launch {
  /** Shell command that reports an event to Butler. */
  hookCommand: string;
  /** Undefined if this computer has no browser that can be controlled. */
  browser?: BrowserTools;
}

/** Everything Butler needs to know about one kind of coding agent. */
export interface Agent {
  name: string;
  /** State before the agent has reported anything. */
  initialState: TaskState;
  /** Program and arguments. */
  command(prompt: string, launch: Launch): string[];
  /** Translates an event from the hook command. Null means nothing changed. */
  onEvent?(event: Record<string, unknown>, prompt: string): StateUpdate | null;
  /** Finds a question in what the terminal shows. */
  readMenu?(screen: string): Menu | null;
}
