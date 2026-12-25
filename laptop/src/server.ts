import { createServer, type IncomingMessage, type Server } from 'node:http';
import { homedir } from 'node:os';
import type { Task } from '@butler/shared';
import type { Manager } from './manager.ts';
import type { Remote } from './remote.ts';
import { str, UserError } from './types.ts';

const MAX_BODY = 4 * 1024 * 1024; // hook events can include whole files

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new UserError('Request is too large', 413);
    chunks.push(chunk);
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
  } catch {
    throw new UserError('Body is not valid JSON');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new UserError('Body must be an object');
  return body as Record<string, unknown>;
}

/** HTTP API. It has no login: only ever listen on a socket private to the user. */
export function createApi(manager: Manager, remote: Remote): Server {
  async function route(req: IncomingMessage): Promise<unknown> {
    const url = new URL(req.url ?? '/', 'http://butler');
    const [root, id, action, extra] = url.pathname.split('/').filter(Boolean);
    const is = (method: string, wanted?: string) => req.method === method && action === wanted;

    if (root === 'tasks' && !extra) {
      if (!id) {
        if (is('GET')) return manager.list();
        if (is('POST')) {
          const body = await readJson(req);
          return manager.start({
            agent: str(body, 'agent', 'claude'),
            prompt: str(body, 'prompt', ''),
            cwd: str(body, 'cwd', homedir()),
          });
        }
      } else {
        if (is('GET')) return manager.get(id);
        if (is('GET', 'screen')) {
          const lines = Number(url.searchParams.get('scrollback') ?? 0);
          if (!Number.isInteger(lines) || lines < 0 || lines > 10_000) throw new UserError('Bad scrollback');
          return { screen: await manager.screen(id, lines) };
        }
        if (is('POST', 'message')) return manager.send(id, str(await readJson(req), 'text'));
        if (is('POST', 'key')) return manager.press(id, str(await readJson(req), 'key'));
        if (is('POST', 'stop')) return manager.stop(id);
        if (is('POST', 'event')) return manager.handleEvent(id, await readJson(req));
      }
    }
    if (root === 'pair' && !id && is('POST')) {
      const body = await readJson(req);
      return remote.pair(body.relay === undefined ? undefined : str(body, 'relay'));
    }
    if (root === 'phones' && !extra) {
      if (!id && is('GET')) return remote.status();
      if (id && is('POST', 'unpair')) return remote.unpair(id);
    }
    throw new UserError('Not found', 404);
  }

  return createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      res.flushHeaders();
      const listener = (task: Task) => res.write(`data: ${JSON.stringify(task)}\n\n`);
      manager.on('task', listener);
      res.on('close', () => manager.off('task', listener));
      return;
    }
    route(req).then(
      (result) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(result ?? { ok: true }));
      },
      (error: Error) => {
        const known = error instanceof UserError;
        if (!known) console.error(error);
        res.writeHead(known ? error.status : 500, { 'content-type': 'application/json', connection: 'close' });
        res.end(JSON.stringify({ error: error.message }));
      },
    );
  });
}
