/**
 * Two versions, released separately (tags server-v… and android-v…); whether they work together is the protocol's
 * business (protocol-version.test.ts), not theirs:
 * - DeskDash on the PC: the server and tray (Directory.Build.props) and this panel, which ships inside the server.
 * - The app: mobile/app.json and mobile/package.json. Android's versionCode follows from it: major * 10000 +
 *   minor * 100 + patch (0.1.0 → 100, 1.2.3 → 10203), so every release gets a higher one, as Android requires.
 * Each version has its changes written for its release (.github/release-notes/changes/windows|android/<version>.md),
 * so raising a version without them stops the release in CI.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const root = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const json = (path: string) => JSON.parse(read(path)) as Record<string, unknown>;
const pcVersion = () => /<Version>([^<]+)<\/Version>/.exec(read('Directory.Build.props'))?.[1];
const changes = (component: string, version: string | undefined) => {
  const path = `.github/release-notes/changes/${component}/${version}.md`;
  assert.ok(existsSync(new URL(path, root)), `${path} is written: what the release changes, for its notes`);
  assert.ok(read(path).trim().length > 0, `${path} is not empty`);
};
const app = () => json('mobile/app.json').expo as { version: string; android: { versionCode: number } };

describe('version', () => {
  it('of DeskDash on the PC is the same in the server and the panel', () => {
    const server = pcVersion();
    assert.ok(server, 'Directory.Build.props has <Version>');

    assert.equal(json('web/admin/package.json').version, server, 'web/admin/package.json');
  });

  it('of the app is the same in app.json and package.json', () => {
    assert.equal(json('mobile/package.json').version, app().version, 'mobile/package.json');
  });

  it("gives Android's versionCode", () => {
    const version = /^(\d+)\.(\d+)\.(\d+)$/.exec(app().version);
    assert.ok(version, 'mobile/app.json has a version as major.minor.patch');
    const [major, minor, patch] = version.slice(1).map(Number);
    assert.ok(minor < 100 && patch < 100, 'minor and patch stay below 100, or versionCode would not grow');

    assert.equal(app().android.versionCode, major * 10000 + minor * 100 + patch);
  });

  it('of DeskDash on the PC has its changes written', () => {
    changes('windows', pcVersion());
  });

  it('of the app has its changes written', () => {
    changes('android', app().version);
  });
});
