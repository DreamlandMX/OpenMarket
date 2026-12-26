declare const process: { env: Record<string, string | undefined> };

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { words } from './words/plugin.ts';

const port = process.env.OM_PORT ?? '4310';

export default defineConfig({
  plugins: [react(), ...(process.env.VITEST ? [] : [words()])],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es' },
  server: { host: '127.0.0.1', port: Number(process.env.OM_WEB_PORT ?? 5173), proxy: { '/api': `http://127.0.0.1:${port}`, '/ws': { target: `ws://127.0.0.1:${port}`, ws: true } } },
});
