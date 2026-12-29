/** The project's page on GitHub Pages (web/site), put together with the demo by scripts/build-simulation.mjs. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { INSTALL_COMMAND } from '../../../mobile/lib/links.ts';

const SITE = 'https://owik100.github.io/DeskDash/';
const root = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8').replace(/\s+/g, ' ');
const page = read('web/site/index.html');

describe("the project's page", () => {
  it('gives the install command of the app', () => {
    assert.ok(page.includes(`<code>${INSTALL_COMMAND}</code>`));
  });

  it('has a title and a description that search results show whole', () => {
    const title = /<title>(.+?)<\/title>/.exec(page)?.[1] ?? '';
    const description = /name="description" content="(.+?)"/.exec(page)?.[1] ?? '';
    assert.ok(title.length > 20 && title.length <= 65, `${title.length}`);
    assert.ok(description.length > 80 && description.length <= 160, `${description.length}`);
  });

  it('names its own address, also in the sitemap', () => {
    assert.ok(page.includes(`<link rel="canonical" href="${SITE}" />`));
    const listed = [...read('web/site/sitemap.xml').matchAll(/<loc>(.+?)<\/loc>/g)].map(found => found[1]);
    assert.deepEqual(listed, [SITE, `${SITE}demo/`]);
  });

  it('has structured data that parses', () => {
    const data = JSON.parse(/<script type="application\/ld\+json">(.+?)<\/script>/.exec(page)?.[1] ?? '') as Record<string, unknown>;
    assert.equal(data['@type'], 'SoftwareApplication');
    assert.equal(data.url, SITE);
  });

  it('links only to places that exist', () => {
    const pictures = [...page.matchAll(/(?:src|href)="\/DeskDash\/([^"]*\.\w+)"/g)].map(found => found[1]);
    assert.ok(pictures.length >= 5);
    for (const file of pictures) {
      const from = [`web/site/${file}`, `.github/readme/${file}`, `web/admin/public/${file}`];
      assert.ok(from.some(path => existsSync(new URL(path, root))), file);
    }
    for (const [, id] of page.matchAll(/href="#([^"]+)"/g)) assert.ok(page.includes(`id="${id}"`), id);
  });
});
