/**
 * The text of the clock mini widget in the dashboard's top bar, from the device's local time. No React here: tested
 * under Node (clock-text.test.ts), and the admin panel's preview uses it too.
 */

import type { HeadWidget } from './protocol/types.ts';

export type ClockFormat = '24h' | '12h';

/** `config.format` of a clock: "12h", or 24h for a missing or any other value. */
export function clockFormatOf(config: HeadWidget['config']): ClockFormat {
  return config?.format === '12h' ? '12h' : '24h';
}

/** 24h: "HH:mm" zero-padded. 12h: "h:mm" (1-12, no pad) and the suffix AM or PM. */
export function clockText(date: Date, format: ClockFormat): { time: string; suffix: 'AM' | 'PM' | null } {
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  if (format === '24h') return { time: `${String(hours).padStart(2, '0')}:${minutes}`, suffix: null };
  return { time: `${hours % 12 || 12}:${minutes}`, suffix: hours < 12 ? 'AM' : 'PM' };
}

/** Milliseconds from this moment to the next full minute, 1 to 60000 (a full minute exactly on the boundary). */
export function msToNextMinute(date: Date): number {
  return 60000 - (date.getSeconds() * 1000 + date.getMilliseconds());
}
