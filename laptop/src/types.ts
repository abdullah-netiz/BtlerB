export type TaskState =
  | 'starting'
  | 'working'
  | 'needs_input' // blocked on a question or an approval
  | 'idle' // finished its turn, ready for the next prompt
  | 'exited' // the agent's process ended by itself
  | 'stopped'; // ended by the user, or its terminal disappeared

export interface Task {
  id: string;
  agent: string;
  prompt: string;
  cwd: string;
  state: TaskState;
  /** Latest human-readable note, such as the agent's last reply. */
  detail: string;
  exitCode: number | null;
  createdAt: number;
  updatedAt: number;
}

export const isFinished = (state: TaskState) => state === 'exited' || state === 'stopped';

/** An error caused by the request, safe to show to the caller. */
export class UserError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
