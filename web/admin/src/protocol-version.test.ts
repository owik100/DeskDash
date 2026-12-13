/**
 * The app's protocol version has to be one the server in the same commit takes (DeskProtocol in
 * src/DeskDash.Server/Transports/SignalR/DeskMessages.cs): the server and the app are released separately, and a
 * server always takes the app built with it. This panel speaks the app's protocol too (it imports mobile/lib/protocol).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const root = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

function constant(text: string, pattern: RegExp, name: string): number {
  const found = pattern.exec(text)?.[1];
  assert.ok(found, `${name} not found`);
  return Number(found);
}

describe('protocol version', () => {
  it("of the app is in the server's range", () => {
    const server = read('src/DeskDash.Server/Transports/SignalR/DeskMessages.cs');
    const min = constant(server, /const int MinVersion = (\d+);/, 'DeskProtocol.MinVersion');
    const max = constant(server, /const int Version = (\d+);/, 'DeskProtocol.Version');
    const app = constant(read('mobile/lib/protocol/client.ts'), /export const PROTOCOL_VERSION = (\d+);/, 'PROTOCOL_VERSION');

    assert.ok(min <= max, `the server's range ${min} to ${max} is empty`);
    assert.ok(app >= min && app <= max, `the app speaks protocol ${app}, the server takes ${min} to ${max}`);
  });
});
