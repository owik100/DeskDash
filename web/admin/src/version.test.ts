/**
 * One version for the whole of DeskDash: the server and tray (Directory.Build.props), the phone app (app.json,
 * package.json) and this panel. Change them together. Android's versionCode follows from it: major * 10000 +
 * minor * 100 + patch (0.1.0 → 100, 1.2.3 → 10203), so every release gets a higher one, as Android requires.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const root = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const json = (path: string) => JSON.parse(read(path)) as Record<string, unknown>;

describe('version', () => {
  it('is the same everywhere', () => {
    const server = /<Version>([^<]+)<\/Version>/.exec(read('Directory.Build.props'))?.[1];
    assert.ok(server, 'Directory.Build.props has <Version>');

    assert.deepEqual(
      {
        'mobile/app.json': (json('mobile/app.json').expo as { version: string }).version,
        'mobile/package.json': json('mobile/package.json').version,
        'web/admin/package.json': json('web/admin/package.json').version,
      },
      { 'mobile/app.json': server, 'mobile/package.json': server, 'web/admin/package.json': server },
    );
  });

  it("gives Android's versionCode", () => {
    const server = /<Version>(\d+)\.(\d+)\.(\d+)<\/Version>/.exec(read('Directory.Build.props'));
    assert.ok(server, 'Directory.Build.props has <Version> as major.minor.patch');
    const [major, minor, patch] = server.slice(1).map(Number);

    const android = (json('mobile/app.json').expo as { android: { versionCode: number } }).android;
    assert.equal(android.versionCode, major * 10000 + minor * 100 + patch);
  });
});
