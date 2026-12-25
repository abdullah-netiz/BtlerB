import { type IncomingMessage, request } from 'node:http';

function open(socketPath: string, method: string, path: string, body?: unknown): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath, method, path, headers: { 'content-type': 'application/json' } }, resolve);
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

export async function call<T>(socketPath: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await open(socketPath, method, path, body);
  let text = '';
  for await (const chunk of res.setEncoding('utf8')) text += chunk;
  const result = JSON.parse(text);
  if (res.statusCode !== 200) throw new Error(result.error);
  return result;
}

/** Yields each task change until the daemon closes. */
export async function* events<T>(socketPath: string): AsyncGenerator<T> {
  const res = await open(socketPath, 'GET', '/events');
  let buffer = '';
  for await (const chunk of res.setEncoding('utf8')) {
    buffer += chunk;
    const parts = buffer.split('\n\n');
    buffer = parts.pop()!;
    for (const part of parts) yield JSON.parse(part.slice('data: '.length));
  }
}
