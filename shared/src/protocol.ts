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

export const KEYS = [
  'Enter', 'Escape', 'Up', 'Down', 'Left', 'Right', 'Tab', 'BTab', 'Space', 'BSpace', 'C-c',
  '1', '2', '3', '4', '5', '6', '7', '8', '9', 'y', 'n',
] as const;
export type Key = (typeof KEYS)[number];

export interface MenuOption {
  label: string;
  detail?: string;
  /** Only set where several options can be chosen. */
  checked?: boolean;
}

/** The option where the user writes an answer instead of choosing one. */
export const FREE_ANSWER = /^Type something/i;

/** A question the agent shows in its terminal, with the answers it offers. */
export interface Menu {
  question: string;
  options: MenuOption[];
  /** The option that Enter would choose. */
  selected: number;
}

/** What is in the terminal now. Null once it is closed. */
export interface Screen {
  screen: string | null;
  menu: Menu | null;
}

export interface Folder {
  path: string;
  parent: string | null;
  folders: string[];
}

/** What a phone can ask a computer to do. `pair` is the only one allowed before pairing. */
export interface Methods {
  pair: { params: { name: string }; result: { id: string; key: string; computer: string } };
  /** Finds out whether the connection still works. */
  ping: { params: Record<string, never>; result: null };
  list: { params: Record<string, never>; result: Task[] };
  start: { params: { agent: string; prompt: string; cwd: string }; result: Task };
  send: { params: { id: string; text: string }; result: null };
  press: { params: { id: string; key: Key }; result: null };
  /** Picks an option of the menu on the screen, by its label. */
  choose: { params: { id: string; label: string }; result: null };
  stop: { params: { id: string }; result: Task };
  /** Removes tasks that are over from the history. Returns what is left. */
  clear: { params: Record<string, never>; result: Task[] };
  /** Sends the screen now, then again on every change. A null id ends it. */
  watch: { params: { id: string | null }; result: Screen };
  folders: { params: { path?: string }; result: Folder };
}
export type Method = keyof Methods;

/** Encrypted messages between phone and computer. */
export type Request = { n: number; method: string; params: Record<string, unknown> };
export type Event = { event: 'task'; task: Task } | ({ event: 'screen'; id: string } & Screen);
export type Response = { n: number; result: unknown } | { n: number; error: string };

/** Unencrypted messages between the relay and a computer. `c` numbers a phone's connection. */
export type RelayToHost = { t: 'ready' | 'beat' } | { t: 'open' | 'close'; c: number } | { t: 'data'; c: number; d: string };
export type HostToRelay = { t: 'data'; c: number; d: string } | { t: 'close'; c: number };

/** WebSocket close codes. */
export const CLOSE = { badRequest: 4000, rejected: 4003, computerOffline: 4004, busy: 4008, replaced: 4009 } as const;

export const MAX_MESSAGE = 1024 * 1024;
