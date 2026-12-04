/**
 * Calls to the server's admin API (/api/admin/...). Every call sends the X-DeskDash-Admin header the server
 * requires; the server also checks that the request comes from this computer.
 */

export const ADMIN_HEADER = 'X-DeskDash-Admin';

/** A failed call: the server's { error, problems? } or what went wrong on the way. */
export class AdminError extends Error {
  readonly status: number;
  readonly problems: readonly string[];

  constructor(message: string, status: number, problems: readonly string[] = []) {
    super(message);
    this.name = 'AdminError';
    this.status = status;
    this.problems = problems;
  }
}

/** Sends a request and returns the JSON answer (undefined for 204). Throws {@link AdminError}. */
export async function adminFetch<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(path, {
      ...rest,
      headers: {
        [ADMIN_HEADER]: '1',
        Accept: 'application/json',
        ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch (error) {
    throw new AdminError(`The server does not answer (${error instanceof Error ? error.message : String(error)}).`, 0);
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const body: unknown = text ? safeParse(text) : undefined;
  if (!response.ok) {
    const { error, problems } = (body ?? {}) as { error?: unknown; problems?: unknown };
    throw new AdminError(
      typeof error === 'string' ? error : `${response.status} ${response.statusText}`,
      response.status,
      Array.isArray(problems) ? problems.filter((p): p is string => typeof p === 'string') : [],
    );
  }
  return body as T;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
