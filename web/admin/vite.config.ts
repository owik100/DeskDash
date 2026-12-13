import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/** The DeskDash server that npm run dev sends /api, /hubs and /preview (the editor's full preview) to. */
const server = process.env.DESKDASH_URL ?? 'http://localhost:5267';

export default defineConfig({
  // The server serves the built panel at /admin.
  base: '/admin/',
  plugins: [react()],
  resolve: {
    alias: {
      // One source for the phone app and the panel: protocol types, DeskClient, the color palette and the widget styles.
      // When another client comes (e.g. an ESP32 screen), this becomes a shared package; see README.
      '@protocol': path('../../mobile/lib/protocol'),
      '@theme': path('../../mobile/constants/theme.ts'),
      '@widget-styles': path('../../mobile/constants/widget-styles.ts'),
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
    outDir: path('../../src/DeskDash.Server/wwwroot/admin'),
    emptyOutDir: true,
  },
});
