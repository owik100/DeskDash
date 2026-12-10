import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LogEntry } from './admin-types.ts';
import { addLines, clockTime, filterLines, shortSource } from './logs-view.ts';

const line = (id: number, level = 'info', message = `line ${id}`, extra: Partial<LogEntry> = {}): LogEntry => ({
  id,
  time: '2026-12-10T14:03:01.1234567+01:00',
  level,
  category: 'DeskDash.Server.Usb.UsbForwarder',
  message,
  exception: null,
  ...extra,
});

describe('addLines', () => {
  it('adds the new lines at the end and keeps the last ones', () => {
    assert.deepEqual(addLines([line(1), line(2)], [line(3)]).map(l => l.id), [1, 2, 3]);
    assert.deepEqual(addLines([line(1), line(2)], [line(3), line(4)], 3).map(l => l.id), [2, 3, 4]);
  });

  it('nothing new: the same list', () => {
    const shown = [line(1)];
    assert.equal(addLines(shown, []), shown);
  });

  it('after a server restart the new lines replace the old ones', () => {
    assert.deepEqual(addLines([line(40), line(41)], [line(1), line(2)]).map(l => l.id), [1, 2]);
  });
});

describe('filterLines', () => {
  const lines = [line(1), line(2, 'warn', 'adb not found'), line(3, 'fail', 'Crash', { exception: 'IOException: disk full' })];

  it('warnings and errors only', () => {
    assert.deepEqual(filterLines(lines, { problemsOnly: true, text: '' }).map(l => l.id), [2, 3]);
  });

  it('finds text in the message, the source and the exception, any case', () => {
    assert.deepEqual(filterLines(lines, { problemsOnly: false, text: 'ADB' }).map(l => l.id), [2]);
    assert.deepEqual(filterLines(lines, { problemsOnly: false, text: 'disk full' }).map(l => l.id), [3]);
    assert.equal(filterLines(lines, { problemsOnly: false, text: 'usbforwarder' }).length, 3);
  });
});

describe('formatting', () => {
  it('shows the time of day with milliseconds', () => {
    assert.equal(clockTime('2026-12-10T14:03:01.1234567+01:00'), '14:03:01.123');
    assert.equal(clockTime('2026-12-10T14:03:01+01:00'), '14:03:01.000');
    assert.equal(clockTime('2026-12-10T14:03:01.5+01:00'), '14:03:01.500');
  });

  it('shortens the source to its last part', () => {
    assert.equal(shortSource('DeskDash.Server.Usb.UsbForwarder'), 'UsbForwarder');
    assert.equal(shortSource('Program'), 'Program');
  });
});
