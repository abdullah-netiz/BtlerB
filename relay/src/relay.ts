import { createServer, type Server } from 'node:http';
import { CLOSE, type HostToRelay, MAX_MESSAGE, type RelayToHost, roomFor } from '@butler/shared';
import { type WebSocket, WebSocketServer } from 'ws';

interface Options {
  maxConnections?: number;
  beatMs?: number;
  greetingMs?: number;
  room?: string;
}

interface Host {
  socket: WebSocket;
  phones: Map<number, WebSocket>;
}

const MAX_PHONES = 16;
const MAX_BUFFER = 8 * MAX_MESSAGE;

/**
 * Passes messages between a computer and its phones. Everything it carries is encrypted with
 * keys it never sees, and it stores and logs nothing.
 *
 * The first message says who is calling: {"host": token} or {"room": id}. A room is the hash
 * of the token, so knowing a room is not enough to pose as its computer.
 *
 * With `room` it serves that computer only, so that a relay on someone's laptop is not open to all.
 */
export function createRelay({ maxConnections = 5000, beatMs = 25_000, greetingMs = 10_000, room: only }: Options = {}): Server {
  const hosts = new Map<string, Host>();
  const alive = new WeakSet<WebSocket>();
  let nextPhone = 1;

  const server = createServer((req, res) => {
    res.writeHead(req.url === '/health' ? 200 : 404).end(req.url === '/health' ? 'ok' : '');
  });
  const wss = new WebSocketServer({ server, maxPayload: MAX_MESSAGE });

  function send(socket: WebSocket, message: string): void {
    if (socket.readyState !== socket.OPEN) return;
    // A receiver that stopped reading must not fill up the relay's memory.
    if (socket.bufferedAmount > MAX_BUFFER) return socket.terminate();
    socket.send(message);
  }
  const tell = (host: Host, message: RelayToHost) => send(host.socket, JSON.stringify(message));

  function addHost(socket: WebSocket, token: string): void {
    const room = roomFor(token);
    if (only && room !== only) return socket.close(CLOSE.rejected);
    // A computer that lost its connection may return before the old one times out.
    hosts.get(room)?.socket.close(CLOSE.replaced);
    const host: Host = { socket, phones: new Map() };
    hosts.set(room, host);
    socket.on('message', (data) => {
      let message: HostToRelay;
      try {
        message = JSON.parse(data.toString());
      } catch {
        return socket.close(CLOSE.badRequest);
      }
      const phone = host.phones.get(message?.c);
      if (!phone) return;
      if (message.t === 'data' && typeof message.d === 'string') send(phone, message.d);
      else if (message.t === 'close') phone.close(CLOSE.rejected);
    });
    socket.on('close', () => {
      if (hosts.get(room) === host) hosts.delete(room);
      for (const phone of host.phones.values()) phone.close(CLOSE.computerOffline);
    });
    tell(host, { t: 'ready' });
  }

  function addPhone(socket: WebSocket, room: string): void {
    const host = hosts.get(room);
    if (!host) return socket.close(CLOSE.computerOffline);
    if (host.phones.size >= MAX_PHONES) return socket.close(CLOSE.busy);
    const c = nextPhone++;
    host.phones.set(c, socket);
    tell(host, { t: 'open', c });
    socket.on('message', (data) => tell(host, { t: 'data', c, d: data.toString() }));
    socket.on('close', () => {
      host.phones.delete(c);
      tell(host, { t: 'close', c });
    });
  }

  wss.on('connection', (socket) => {
    socket.on('error', () => {}); // always followed by 'close'
    if (wss.clients.size > maxConnections) return socket.close(CLOSE.busy);
    alive.add(socket);
    socket.on('pong', () => alive.add(socket));
    const timer = setTimeout(() => socket.close(CLOSE.badRequest), greetingMs);
    socket.on('close', () => clearTimeout(timer));
    socket.once('message', (data) => {
      clearTimeout(timer);
      let greeting: { host?: unknown; room?: unknown } | null;
      try {
        greeting = JSON.parse(data.toString());
      } catch {
        return socket.close(CLOSE.badRequest);
      }
      if (typeof greeting?.host === 'string' && greeting.host.length >= 32) addHost(socket, greeting.host);
      else if (typeof greeting?.room === 'string') addPhone(socket, greeting.room);
      else socket.close(CLOSE.badRequest);
    });
  });

  const beat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.delete(socket)) socket.terminate();
      else socket.ping();
    }
    // Lets a computer notice that the relay is gone, which ping does not show it.
    for (const host of hosts.values()) tell(host, { t: 'beat' });
  }, beatMs);
  server.on('close', () => clearInterval(beat));
  return server;
}
