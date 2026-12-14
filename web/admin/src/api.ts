/**
 * Calls to the server's admin API (/api/admin/...). Every call sends the X-DeskDash-Admin header the server
 * requires; the browser adds the admin key's cookie (given by the link the server shows at start); the server also
 * checks that the request comes from this computer.
 */

import { useSyncExternalStore } from 'react';
import { edition } from '@edition';

export const ADMIN_HEADER = 'X-DeskDash-Admin';

/** A failed call: the server's { error, problems? } or what went wrong on the way. */
export class AdminError extends Error {
  readonly status: number;
  readonly problems: readonly string[];
  /** The server's code, e.g. "adminKey" when this browser has no admin key. */
  readonly code: string | undefined;

  constructor(message: string, status: number, problems: readonly string[] = [], code?: string) {
    super(message);
    this.name = 'AdminError';
    this.status = status;
    this.problems = problems;
    this.code = code;
  }
}

// Set when the server refuses a call for want of the admin key (opened without the link, or the key changed);
// cleared by the next call it answers.
let missingKey = false;
const keyListeners = new Set<() => void>();

function setMissingKey(value: boolean) {
  if (missingKey === value) return;
  missingKey = value;
  keyListeners.forEach(listener => listener());
}

/** True while the server says this browser has no admin key: the panel then shows how to open it. */
export function useMissingAdminKey(): boolean {
  return useSyncExternalStore(
    listener => {
      keyListeners.add(listener);
      return () => keyListeners.delete(listener);
    },
    () => missingKey,
  );
}

/** Sends a request and returns the JSON answer (undefined for 204). Throws {@link AdminError}. */
export async function adminFetch<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let response: Response;
  try {
    response = await edition.send(path, {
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

  if (response.status !== 403) setMissingKey(false);
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const body: unknown = text ? safeParse(text) : undefined;
  if (!response.ok) {
    const { error, problems, code } = (body ?? {}) as { error?: unknown; problems?: unknown; code?: unknown };
    if (response.status === 403 && code === 'adminKey') setMissingKey(true);
    throw new AdminError(
      typeof error === 'string' ? error : `${response.status} ${response.statusText}`,
      response.status,
      Array.isArray(problems) ? problems.filter((p): p is string => typeof p === 'string') : [],
      typeof code === 'string' ? code : undefined,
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
