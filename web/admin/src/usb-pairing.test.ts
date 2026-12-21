import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PairingCode, UsbDevice, UsbStatus } from './admin-types.ts';
import { pairingAddresses, usbSummary } from './usb-pairing.ts';

const code: PairingCode = {
  code: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  manualCode: 'K7QM4XPA9TRD',
  expiresAt: '2026-12-11T10:00:00Z',
  addresses: ['https://192.168.0.5:52687'],
  usbAddress: 'https://localhost:52687',
  fingerprint: 'ab'.repeat(32),
  browserEnabled: false,
  checkCode: 'ABAB ABAB ABAB',
};

const status = (state: UsbStatus['state'], devices: UsbDevice[] = [], message: string | null = null): UsbStatus => ({
  state,
  port: 52687,
  adb: state === 'noAdb' ? null : 'C:/sdk/platform-tools/adb.exe',
  message,
  devices,
  manualCommand: 'adb reverse tcp:52687 tcp:52687',
});

const device = (state: string, forwarded = false, error: string | null = null): UsbDevice => ({ serial: 'abc123', state, forwarded, error });

describe('pairingAddresses', () => {
  it('puts only the cable address in the code over USB, else the network ones', () => {
    assert.deepEqual(pairingAddresses(code, true), ['https://localhost:52687']);
    assert.deepEqual(pairingAddresses(code, false), ['https://192.168.0.5:52687']);
  });
});

describe('usbSummary', () => {
  it('waits while the setting is being turned on and adb starts', () => {
    assert.equal(usbSummary(undefined).tone, 'wait');
    assert.equal(usbSummary(status('off')).tone, 'wait');
    assert.equal(usbSummary(status('starting')).text, 'Starting adb…');
  });

  it('says where to get adb when it is missing', () => {
    const summary = usbSummary(status('noAdb'));
    assert.equal(summary.tone, 'problem');
    assert.match(summary.link?.href ?? '', /platform-tools/);
  });

  it('asks to plug in, to allow debugging, and is ready once the device reaches the server', () => {
    assert.match(usbSummary(status('watching')).text, /Plug in the device/);
    assert.deepEqual(usbSummary(status('watching', [device('unauthorized')])), {
      tone: 'problem',
      text: 'Allow USB debugging on the phone: the prompt on its screen.',
    });
    assert.equal(usbSummary(status('watching', [device('device')])).tone, 'wait');
    assert.deepEqual(usbSummary(status('watching', [device('unauthorized'), { ...device('device', true), serial: 'mi9t' }])), {
      tone: 'ready',
      text: 'Ready: mi9t on the cable. Scan the code.',
    });
  });

  it("passes adb's errors on", () => {
    assert.equal(usbSummary(status('error', [], 'adb start-server failed')).text, 'adb start-server failed');
    assert.equal(usbSummary(status('watching', [device('device', false, 'no such port')])).tone, 'problem');
  });
});
