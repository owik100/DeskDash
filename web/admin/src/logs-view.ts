/**
 * The Logs tab's list, without React: new lines from GET /api/admin/logs added to those shown, and the filter.
 * Tested with node --test.
 */
import type { LogEntry } from './admin-types.ts';

/** The most lines the tab keeps; the server keeps 2000 in memory. */
export const MAX_LINES = 2000;

/**
 * The lines shown after an answer: the new ones added at the end, the oldest dropped past {@link MAX_LINES}. Lines
 * with ids not after the last shown mean the server restarted (ids start again at 1): they replace the list.
 */
export function addLines(shown: readonly LogEntry[], incoming: readonly LogEntry[], max = MAX_LINES): LogEntry[] {
  if (incoming.length === 0) return shown as LogEntry[];
  const last = shown.at(-1)?.id ?? 0;
  const next = incoming[0].id <= last ? [...incoming] : [...shown, ...incoming];
  return next.length > max ? next.slice(next.length - max) : next;
}

export interface LogFilter {
  /** Warnings and errors only. */
  problemsOnly: boolean;
  /** Text to find in the message, the source or the exception, any case. */
  text: string;
}

export const PROBLEM_LEVELS: ReadonlySet<string> = new Set(['warn', 'fail', 'crit']);

export function filterLines(lines: readonly LogEntry[], filter: LogFilter): LogEntry[] {
  const text = filter.text.trim().toLowerCase();
  return lines.filter(
    line =>
      (!filter.problemsOnly || PROBLEM_LEVELS.has(line.level)) &&
      (text === '' ||
        line.message.toLowerCase().includes(text) ||
        line.category.toLowerCase().includes(text) ||
        (line.exception?.toLowerCase().includes(text) ?? false)),
  );
}

/** "14:03:01.123" from the server's local ISO time ("2026-12-10T14:03:01.1234567+01:00"). */
export function clockTime(iso: string): string {
  const match = /T(\d{2}:\d{2}:\d{2})(\.\d{1,3})?/.exec(iso);
  return match ? match[1] + (match[2] ?? '.000').padEnd(4, '0') : iso;
}

/** The last part of the source: "DeskDash.Server.Usb.UsbForwarder" → "UsbForwarder". */
export function shortSource(category: string): string {
  return category.slice(category.lastIndexOf('.') + 1) || category;
}
