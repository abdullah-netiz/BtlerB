/** An error caused by the request, safe to show to the caller. */
export class UserError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Reads a text field from untrusted input. */
export function str(body: Record<string, unknown>, name: string, fallback?: string): string {
  const value = body[name] ?? fallback;
  if (typeof value !== 'string') throw new UserError(`"${name}" must be text`);
  return value;
}
