import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { HeadWidget } from './protocol/types.ts';
import { clockFormatOf, clockText, msToNextMinute } from './clock-text.ts';

const at = (h: number, m: number, s = 0, ms = 0) => new Date(2026, 11, 15, h, m, s, ms);

describe('clockText', () => {
  it('writes 24h as zero-padded HH:mm without a suffix', () => {
    assert.deepEqual(clockText(at(14, 32), '24h'), { time: '14:32', suffix: null });
    assert.deepEqual(clockText(at(9, 5), '24h'), { time: '09:05', suffix: null });
  });

  it('writes 12h as h:mm with AM/PM, with 12 at midnight and noon', () => {
    assert.deepEqual(clockText(at(0, 5), '12h'), { time: '12:05', suffix: 'AM' });
    assert.deepEqual(clockText(at(12, 0), '12h'), { time: '12:00', suffix: 'PM' });
    assert.deepEqual(clockText(at(23, 59), '12h'), { time: '11:59', suffix: 'PM' });
    assert.deepEqual(clockText(at(9, 5), '12h'), { time: '9:05', suffix: 'AM' });
    assert.deepEqual(clockText(at(13, 0), '12h'), { time: '1:00', suffix: 'PM' });
  });
});

describe('clockFormatOf', () => {
  it('is 12h only for "12h", and 24h for anything else', () => {
    assert.equal(clockFormatOf({ format: '12h' }), '12h');
    const others: HeadWidget['config'][] = [undefined, {}, { format: '24h' }, { format: 'x' }, { format: 12 }];
    for (const c of others) {
      assert.equal(clockFormatOf(c), '24h');
    }
  });
});

describe('msToNextMinute', () => {
  it('is the time left to the next minute boundary, 1 to 60000', () => {
    assert.equal(msToNextMinute(at(10, 0, 0)), 60000);
    assert.equal(msToNextMinute(at(10, 0, 59, 500)), 500);
    assert.equal(msToNextMinute(at(10, 0, 59, 999)), 1);
  });
});
