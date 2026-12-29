import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/** The DeskDash server that npm run dev sends /api, /hubs and /preview (the editor's full preview) to. */
const server = process.env.DESKDASH_URL ?? 'http://localhost:5267';

/** The panel's version (kept equal to the server's by version.test.ts), shown by the web simulation. */
const version = (JSON.parse(readFileSync(path('package.json'), 'utf8')) as { version: string }).version;

/**
 * What search engines and link previews show for the demo, in place of the shipped panel's title. The project's own page
 * is web/site/index.html.
 */
const demoHead = (): Plugin => {
  const url = 'https://owik100.github.io/DeskDash/demo/';
  const title = 'DeskDash live demo: try the PC dashboard in your browser';
  const description =
    'Try DeskDash with nothing installed: edit a dashboard and see it on a simulated Android phone, with PC readings, sound, music, weather and timers.';
  const meta = (attrs: Record<string, string>) => ({ tag: 'meta', attrs, injectTo: 'head' as const });
  return {
    name: 'demo-head',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { path: page }) {
        if (page !== '/index.html') return html;
        const own = '<title>DeskDash admin</title>';
        if (!html.includes(own)) throw new Error(`index.html has no ${own} to replace.`);
        return {
          html: html.replace(own, `<title>${title}</title>`),
          tags: [
            meta({ name: 'description', content: description }),
            { tag: 'link', attrs: { rel: 'canonical', href: url }, injectTo: 'head' },
            meta({ property: 'og:type', content: 'website' }),
            meta({ property: 'og:site_name', content: 'DeskDash' }),
            meta({ property: 'og:url', content: url }),
            meta({ property: 'og:title', content: title }),
            meta({ property: 'og:description', content: description }),
            meta({ property: 'og:image', content: 'https://owik100.github.io/DeskDash/social.jpg' }),
            meta({ name: 'twitter:card', content: 'summary_large_image' }),
          ],
        };
      },
    },
  };
};

/**
 * npm run build: the panel the server ships. npm run build:simulation (mode simulation): the web simulation's panel for
 * GitHub Pages, answered by a simulated server in the browser (src/simulation), and the pairing page the panel's QR
 * code points to (pair/index.html); scripts/build-simulation.mjs moves that one to /DeskDash/pair/ and adds the phone app
 * and the project's page.
 */
export default defineConfig(({ mode }) => {
  const simulation = mode === 'simulation';
  return {
    // Transform every module (also the ones imported from mobile/) with this tsconfig instead of looking for the
    // nearest one, so a mobile/tsconfig.json that extends expo/tsconfig.base (not installed here) never breaks the build.
    tsconfig: './tsconfig.json',
    // The server serves the built panel at /admin; GitHub Pages serves the simulation at /DeskDash/demo.
    base: simulation ? '/DeskDash/demo/' : '/admin/',
    define: simulation ? { 'import.meta.env.VITE_DESKDASH_VERSION': JSON.stringify(version) } : {},
    plugins: simulation ? [react(), demoHead()] : [react()],
    resolve: {
      alias: {
        // One source for the phone app and the panel: protocol types, DeskClient, the color palette and the widget styles.
        // When another client comes (e.g. an ESP32 screen), this becomes a shared package; see README.
        '@protocol': path('../../mobile/lib/protocol'),
        '@theme': path('../../mobile/constants/theme.ts'),
        '@widget-styles': path('../../mobile/constants/widget-styles.ts'),
        // What differs between the shipped panel and the simulation's (src/edition-types.ts).
        '@edition': path(simulation ? 'src/simulation/edition.tsx' : 'src/edition.ts'),
      },
      // The phone's client.ts imports @microsoft/signalr: take the panel's own copy, so the panel builds without
      // mobile/node_modules and both don't end up in the bundle.
      dedupe: ['@microsoft/signalr'],
    },
    server: {
      port: 5173,
      strictPort: true,
      // Same origin for the browser; the server sees requests from this computer, as the admin API requires.
      proxy: {
        '/api': server,
        '/hubs': { target: server, ws: true },
        '/preview': server,
      },
    },
    build: {
      outDir: path(simulation ? '../../artifacts/simulation/demo' : '../../src/DeskDash.Server/wwwroot/admin'),
      emptyOutDir: true,
      // The pairing page lives on GitHub Pages only: the server never serves it.
      rolldownOptions: simulation ? { input: { main: path('index.html'), pair: path('pair/index.html') } } : {},
    },
  };
});
