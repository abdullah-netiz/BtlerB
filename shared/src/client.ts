import { CLOSE, type Event, type Method, type Methods, type Response } from './protocol.ts';
import { decode, encode, greet, type Random, type Session } from './secure.ts';

/** What a phone needs to reach a computer. The key is secret. */
export interface Credentials {
  relay: string;
  room: string;
  id: string;
  key: string;
}

const PREFIX = 'butler:';

export function toPairingCode({ relay, room, id, key }: Credentials): string {
  return PREFIX + encode(new TextEncoder().encode(JSON.stringify([relay, room, id, key])));
}

export function fromPairingCode(code: string): Credentials {
  try {
    const text = code.trim();
    if (!text.startsWith(PREFIX)) throw new Error();
    const parts = JSON.parse(new TextDecoder().decode(decode(text.slice(PREFIX.length))));
    if (!Array.isArray(parts) || parts.length !== 4 || parts.some((part) => typeof part !== 'string')) throw new Error();
    const [relay, room, id, key] = parts as [string, string, string, string];
    if (!/^wss?:\/\//.test(relay)) throw new Error();
    return { relay, room, id, key };
  } catch {
    throw new Error('That is not a Butler pairing code');
  }
}

export type Status = 'connecting' | 'online' | 'computer-offline' | 'relay-offline' | 'rejected';

interface Options {
  random: Random;
  /** How often to check a quiet connection, and how long to wait for the answer. */
  checkMs?: number;
  answerMs?: number;
  onStatus?: (status: Status) => void;
  onEvent?: (event: Event) => void;
}

interface Pending {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** The phone's connection to a computer. Reconnects by itself until closed. */
export class Client {
  status: Status = 'connecting';
  private readonly credentials: Credentials;
  private readonly options: Options;
  private socket: WebSocket | null = null;
  private session: Session | null = null;
  private readonly pending = new Map<number, Pending>();
  private next = 1;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private checks: ReturnType<typeof setInterval> | undefined;
  private closed = false;

  constructor(credentials: Credentials, options: Options) {
    this.credentials = credentials;
    this.options = options;
    this.checks = setInterval(() => this.session && this.check(), options.checkMs ?? 20_000);
    this.connect();
  }

  /** Requests are never repeated by themselves: a prompt must not be sent twice. */
  call<M extends Method>(method: M, params: Methods[M]['params'], timeoutMs = 15_000): Promise<Methods[M]['result']> {
    const { socket, session } = this;
    if (!socket || !session) return Promise.reject(new Error('Not connected to your computer'));
    return new Promise((resolve, reject) => {
      const n = this.next++;
      const timer = setTimeout(() => {
        this.pending.delete(n);
        reject(new Error('Your computer did not answer. Check the task before trying again.'));
        this.drop(socket, 'computer-offline');
      }, timeoutMs);
      this.pending.set(n, { resolve, reject, timer });
      socket.send(session.encrypt({ n, method, params }));
    });
  }

  /**
   * Makes sure the connection works, for example when the app is opened again. After Wi-Fi drops,
   * a dead connection can look open for minutes, so the only way to know is to ask.
   */
  check(): void {
    if (this.closed) return;
    // No answer drops the connection, which starts a new one. Any answer will do, even an error.
    if (this.session) return void this.call('ping', {}, this.options.answerMs ?? 6000).catch(() => {});
    if (this.socket) return;
    clearTimeout(this.timer);
    this.failures = 0;
    this.connect();
  }

  close(): void {
    this.closed = true;
    clearInterval(this.checks);
    if (this.socket) this.drop(this.socket, 'connecting');
    clearTimeout(this.timer);
  }

  private connect(): void {
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.credentials.relay);
    } catch {
      return this.retryLater('relay-offline');
    }
    this.socket = socket;
    const { id, key, room } = this.credentials;
    const greeting = greet(id, decode(key), this.options.random);
    this.timer = setTimeout(() => this.drop(socket, 'relay-offline'), 10_000);

    socket.onopen = () => {
      if (this.socket !== socket) return;
      socket.send(JSON.stringify({ room }));
      socket.send(greeting.hello);
    };
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket) return;
      try {
        if (this.session) return this.receive(this.session.decrypt(String(data)) as Response | Event);
        this.session = greeting.finish(String(data));
      } catch {
        return this.drop(socket, 'relay-offline');
      }
      clearTimeout(this.timer);
      this.failures = 0;
      this.setStatus('online');
    };
    socket.onclose = ({ code }) =>
      this.drop(socket, code === CLOSE.computerOffline ? 'computer-offline' : code === CLOSE.rejected ? 'rejected' : 'relay-offline');
    socket.onerror = () => this.drop(socket, 'relay-offline');
  }

  private receive(message: Response | Event): void {
    if ('event' in message) return this.options.onEvent?.(message);
    const pending = this.pending.get(message.n);
    if (!pending) return;
    this.pending.delete(message.n);
    clearTimeout(pending.timer);
    if ('error' in message) pending.reject(new Error(message.error));
    else pending.resolve(message.result);
  }

  private drop(socket: WebSocket, status: Status): void {
    if (this.socket !== socket) return;
    this.socket = null;
    this.session = null;
    socket.close();
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new Error('The connection dropped. Check the task before trying again.'));
    }
    this.pending.clear();
    if (!this.closed) this.retryLater(status);
  }

  private retryLater(status: Status): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.connect(), Math.min(1000 * 2 ** this.failures++, 15_000));
    this.setStatus(status);
  }

  private setStatus(status: Status): void {
    this.status = status;
    this.options.onStatus?.(status);
  }
}

/** Uses a one-time pairing code to get this phone's own long-term credentials. */
export async function pair(code: string, name: string, random: Random): Promise<Credentials & { computer: string }> {
  const temporary = fromPairingCode(code);
  let client: Client | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      client = new Client(temporary, {
        random,
        onStatus(status) {
          if (status === 'online') resolve();
          else if (status === 'rejected') reject(new Error('This code has expired or was already used. Run "butler pair" again.'));
          else if (status === 'computer-offline') reject(new Error('Your computer is not connected. Is "butler daemon" running?'));
          else reject(new Error(`Could not reach ${temporary.relay}. Is the relay running, and is your phone on the right network?`));
        },
      });
    });
    const { id, key, computer } = await client!.call('pair', { name });
    return { relay: temporary.relay, room: temporary.room, id, key, computer };
  } finally {
    client?.close();
  }
}
