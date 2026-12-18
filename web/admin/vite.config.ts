import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/** The DeskDash server that npm run dev sends /api, /hubs and /preview (the editor's full preview) to. */
const server = process.env.DESKDASH_URL ?? 'http://localhost:5267';

/** The panel's version (kept equal to the server's by version.test.ts), shown by the web simulation. */
const version = (JSON.parse(readFileSync(path('package.json'), 'utf8')) as { version: string }).version;

/**
 * npm run build: the panel the server ships. npm run build:simulation (mode simulation): the web simulation's panel for
 * GitHub Pages, answered by a simulated server in the browser (src/simulation), and the pairing page the panel's QR
 * code points to (pair/index.html, /DeskDash/pair/); scripts/build-simulation.mjs adds the phone app beside them.
 */
export default defineConfig(({ mode }) => {
  const simulation = mode === 'simulation';
  return {
    // Transform every module (also the ones imported from mobile/) with this tsconfig instead of looking for the
    // nearest one, so a mobile/tsconfig.json that extends expo/tsconfig.base (not installed here) never breaks the build.
    tsconfig: './tsconfig.json',
    // The server serves the built panel at /admin; GitHub Pages serves the simulation at /DeskDash.
    base: simulation ? '/DeskDash/' : '/admin/',
    define: simulation ? { 'import.meta.env.VITE_DESKDASH_VERSION': JSON.stringify(version) } : {},
    plugins: [react()],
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
      outDir: path(simulation ? '../../artifacts/simulation' : '../../src/DeskDash.Server/wwwroot/admin'),
      emptyOutDir: true,
      // The pairing page lives on GitHub Pages only: the server never serves it.
      rolldownOptions: simulation ? { input: { main: path('index.html'), pair: path('pair/index.html') } } : {},
    },
  };
});
