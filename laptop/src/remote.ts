import { randomBytes } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import {
  answer, decode, encode, type Event, type HostToRelay, type Method, type Methods, type RelayToHost,
  type Request, type Response, roomFor, type Screen, type Session, type Task, toPairingCode,
} from '@butler/shared';
import type { Manager } from './manager.ts';
import type { Store } from './store.ts';
import { str, UserError } from './types.ts';

const PAIRING_MS = 10 * 60_000;
const SILENCE_MS = 60_000; // the relay sends a beat every 25 seconds
const SCROLLBACK = 200;

const random = (n: number) => new Uint8Array(randomBytes(n));

interface Phone {
  session: Session;
  /** Null while it only holds a one-time pairing code. */
  deviceId: string | null;
  pairingId: string | null;
  watching: string | null;
  lastScreen: string;
}

/** Long replies are cut, so that a list of tasks always fits in one message. */
const clip = (task: Task): Task => ({ ...task, prompt: task.prompt.slice(0, 4000), detail: task.detail.slice(0, 4000) });

/** Lets paired phones control this computer through the relay. */
export class Remote {
  private readonly store: Store;
  private readonly manager: Manager;
  private readonly pairings = new Map<string, { key: Uint8Array; expires: number }>();
  private readonly phones = new Map<number, Phone>();
  private socket: WebSocket | null = null;
  private ready = false;
  private failures = 0;
  private retry: NodeJS.Timeout | undefined;
  private silence: NodeJS.Timeout | undefined;
  private screens: NodeJS.Timeout | undefined;
  private closed = false;

  constructor(store: Store, manager: Manager) {
    this.store = store;
    this.manager = manager;
    manager.on('task', (task) => {
      for (const [c, phone] of this.phones) if (phone.deviceId) this.push(c, phone, { event: 'task', task: clip(task) });
    });
    // Without phones there is no reason to be reachable from outside.
    if (store.devices().length > 0) this.connect();
  }

  status() {
    return {
      relay: this.store.setting('relay') ?? null,
      connected: this.ready,
      room: roomFor(this.hostToken()),
      devices: this.store.devices().map(({ key: _, ...device }) => device),
    };
  }

  /** Creates a code that one phone can use within ten minutes. */
  async pair(relay?: string): Promise<{ code: string; relay: string }> {
    const known = this.store.setting('relay');
    const url = relay?.replace(/\/+$/, '') ?? known;
    if (!url) throw new UserError('Which relay? For example: butler pair --relay ws://192.168.1.5:8787');
    if (!URL.canParse(url) || !/^wss?:$/.test(new URL(url).protocol)) throw new UserError('The relay address must start with ws:// or wss://');
    if (url !== known) {
      this.store.setSetting('relay', url);
      this.disconnect();
    }
    if (!this.socket) {
      this.failures = 0;
      this.connect();
    }
    for (let i = 0; !this.ready; i++) {
      if (i === 50) throw new UserError(`Could not reach the relay at ${url}`, 503);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    for (const [id, { expires }] of this.pairings) if (expires < Date.now()) this.pairings.delete(id);
    const id = encode(random(12));
    const key = random(32);
    this.pairings.set(id, { key, expires: Date.now() + PAIRING_MS });
    return { relay: url, code: toPairingCode({ relay: url, room: roomFor(this.hostToken()), id, key: encode(key) }) };
  }

  unpair(id: string): void {
    if (!this.store.removeDevice(id)) throw new UserError(`No phone "${id}"`, 404);
    for (const [c, phone] of this.phones) if (phone.deviceId === id) this.reject(c);
  }

  close(): void {
    this.closed = true;
    this.disconnect();
  }

  private hostToken(): string {
    let token = this.store.setting('hostToken');
    if (!token) {
      token = encode(random(32));
      this.store.setSetting('hostToken', token);
    }
    return token;
  }

  private connect(): void {
    clearTimeout(this.retry);
    const relay = this.store.setting('relay');
    if (this.closed || !relay) return;
    const socket = new WebSocket(relay);
    this.socket = socket;
    const lost = () => {
      if (this.socket !== socket) return;
      this.disconnect();
      if (this.closed) return;
      this.retry = setTimeout(() => this.connect(), Math.min(1000 * 2 ** this.failures++, 30_000));
    };
    const heard = () => {
      clearTimeout(this.silence);
      this.silence = setTimeout(lost, SILENCE_MS);
    };
    heard();
    socket.onopen = () => socket.send(JSON.stringify({ host: this.hostToken() }));
    socket.onclose = lost;
    socket.onerror = lost;
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket) return;
      heard();
      try {
        this.receive(JSON.parse(String(data)) as RelayToHost);
      } catch (error) {
        console.error('Bad message from the relay:', (error as Error).message);
      }
    };
  }

  private disconnect(): void {
    const { socket } = this;
    this.socket = null;
    this.ready = false;
    this.phones.clear();
    clearTimeout(this.retry);
    clearTimeout(this.silence);
    clearTimeout(this.screens);
    this.screens = undefined;
    socket?.close();
  }

  private receive(message: RelayToHost): void {
    switch (message.t) {
      case 'ready':
        this.ready = true;
        this.failures = 0;
        return;
      case 'close':
        this.phones.delete(message.c);
        return;
      case 'data': {
        const phone = this.phones.get(message.c);
        try {
          if (!phone) return this.greet(message.c, message.d);
          void this.handle(message.c, phone, phone.session.decrypt(message.d) as Request);
        } catch {
          // Unknown phone, wrong key, or a message that was tampered with.
          this.reject(message.c);
        }
      }
    }
  }

  private greet(c: number, hello: string): void {
    const reply = answer(hello, (id) => {
      const pairing = this.pairings.get(id);
      if (pairing) return pairing.expires > Date.now() ? pairing.key : undefined;
      const device = this.store.devices().find((candidate) => candidate.id === id);
      return device && decode(device.key);
    }, random);
    const pairing = this.pairings.has(reply.id);
    this.phones.set(c, {
      session: reply.session,
      deviceId: pairing ? null : reply.id,
      pairingId: pairing ? reply.id : null,
      watching: null,
      lastScreen: '',
    });
    this.toRelay({ t: 'data', c, d: reply.answer });
  }

  private async handle(c: number, phone: Phone, { n, method, params }: Request): Promise<void> {
    if (phone.deviceId) this.store.touchDevice(phone.deviceId);
    let response: Response;
    try {
      if ((method === 'pair') !== (phone.pairingId !== null)) throw new UserError('Not allowed');
      const run = Object.hasOwn(this.methods, method) ? this.methods[method as Method] : undefined;
      if (!run) throw new UserError('Update Butler on your computer to use this');
      response = { n, result: (await run(params ?? {}, phone)) ?? null };
    } catch (error) {
      const known = error instanceof UserError;
      if (!known) console.error(error);
      response = { n, error: known ? error.message : 'Something went wrong on your computer' };
    }
    this.push(c, phone, response);
  }

  private readonly methods: {
    [M in Method]: (params: Record<string, unknown>, phone: Phone) => Promise<Methods[M]['result'] | void>;
  } = {
    pair: async (params, phone) => {
      // Deleting it is what makes the code work only once.
      if (!this.pairings.delete(phone.pairingId!)) throw new UserError('This code was already used');
      const device = { id: encode(random(12)), key: encode(random(32)), name: str(params, 'name').slice(0, 60) || 'Phone' };
      this.store.addDevice(device);
      return { id: device.id, key: device.key, computer: hostname() };
    },
    ping: async () => null,
    list: async () => this.manager.list().slice(0, 50).map(clip),
    start: async (params) =>
      clip(await this.manager.start({ agent: str(params, 'agent'), prompt: str(params, 'prompt'), cwd: str(params, 'cwd') })),
    send: (params) => this.manager.send(str(params, 'id'), str(params, 'text')),
    press: (params) => this.manager.press(str(params, 'id'), str(params, 'key')),
    choose: (params) => this.manager.choose(str(params, 'id'), str(params, 'label')),
    stop: async (params) => clip(await this.manager.stop(str(params, 'id'))),
    clear: async () => (await this.manager.clear()).slice(0, 50).map(clip),
    watch: async (params, phone) => {
      phone.watching = params.id === null ? null : str(params, 'id');
      if (!phone.watching) return { screen: null, menu: null };
      const now = await this.screenOf(phone.watching);
      phone.lastScreen = JSON.stringify(now);
      this.screens ??= setTimeout(() => this.pushScreens(), 500);
      return now;
    },
    folders: async (params) => {
      const path = str(params, 'path', homedir());
      if (!isAbsolute(path)) throw new UserError('Not a full path');
      let entries;
      try {
        entries = await readdir(path, { withFileTypes: true });
      } catch {
        throw new UserError(`Cannot open ${path}`);
      }
      const folders = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => join(path, entry.name));
      return { path, parent: path === '/' ? null : dirname(path), folders: folders.sort((a, b) => a.localeCompare(b)).slice(0, 500) };
    },
  };

  private async screenOf(id: string): Promise<Screen> {
    try {
      const [screen, menu] = await Promise.all([this.manager.screen(id, SCROLLBACK), this.manager.menu(id)]);
      return { screen: screen.trimEnd(), menu };
    } catch (error) {
      if (error instanceof UserError && error.status === 409) return { screen: null, menu: null };
      throw error;
    }
  }

  private async pushScreens(): Promise<void> {
    const watched = new Set([...this.phones.values()].flatMap((phone) => phone.watching ?? []));
    for (const id of watched) {
      const now = await this.screenOf(id).catch(() => null);
      if (!now?.screen) continue;
      const seen = JSON.stringify(now);
      for (const [c, phone] of this.phones) {
        if (phone.watching !== id || phone.lastScreen === seen) continue;
        phone.lastScreen = seen;
        this.push(c, phone, { event: 'screen', id, ...now });
      }
    }
    const again = !this.closed && [...this.phones.values()].some((phone) => phone.watching);
    this.screens = again ? setTimeout(() => this.pushScreens(), 500) : undefined;
  }

  private push(c: number, phone: Phone, message: Event | Response): void {
    // It may have left, or been unpaired, while its request was running.
    if (this.phones.get(c) === phone) this.toRelay({ t: 'data', c, d: phone.session.encrypt(message) });
  }

  private reject(c: number): void {
    this.phones.delete(c);
    this.toRelay({ t: 'close', c });
  }

  private toRelay(message: HostToRelay): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }
}
