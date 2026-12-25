import type { TaskState } from '@butler/shared';

export interface StateUpdate {
  state: TaskState;
  detail?: string;
}

/** Everything Butler needs to know about one kind of coding agent. */
export interface Agent {
  name: string;
  /** State before the agent has reported anything. */
  initialState: TaskState;
  /** Program and arguments. `hookCommand` is a shell command that reports an event to Butler. */
  command(prompt: string, hookCommand: string): string[];
  /** Translates an event from the hook command. Null means nothing changed. */
  onEvent?(event: Record<string, unknown>, prompt: string): StateUpdate | null;
}
