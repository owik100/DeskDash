/// <reference types="node" />
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { describe, test } from 'node:test';

import { hex, hmacSha256Hex, sha256 } from './hmac.ts';

describe('sha256', () => {
  test('matches Node for lengths around the block edges', () => {
    for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 120, 200]) {
      const data = new Uint8Array(length).map((_, i) => (i * 31 + 7) & 0xff);
      assert.equal(hex(sha256(data)), createHash('sha256').update(data).digest('hex'), `length ${length}`);
    }
  });
});

describe('hmacSha256Hex', () => {
  test('the known value the server computes too (PairingCodesTests)', () => {
    assert.equal(
      hmacSha256Hex('K7QM4XPA9TRD', '00112233445566778899aabbccddeeff' + 'ab'.repeat(32)),
      'e57347fa18b163502e1df76b331fcf312d6f4a2deb6cf6a366cc118288f877d8',
    );
  });

  test('matches Node, also with a key longer than a block and UTF-8 text', () => {
    for (const [key, message] of [['', ''], ['k'.repeat(100), 'message'], ['zażółć', 'gęślą jaźń']]) {
      assert.equal(hmacSha256Hex(key, message), createHmac('sha256', key).update(message).digest('hex'));
    }
  });
});
