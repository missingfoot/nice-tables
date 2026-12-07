import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The demo: `npm run dev` serves it, `npm run demo:build` builds it into demo-dist for the smoke test. hostile.html is
// the same demo on a page with rude global styles, to check none of them reach the tables
export default defineConfig({
  root: 'demo',
  build: {
    outDir: '../demo-dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'demo/index.html'),
        hostile: resolve(import.meta.dirname, 'demo/hostile.html'),
        bench: resolve(import.meta.dirname, 'demo/bench.html'),
      },
    },
  },
  esbuild: { jsx: 'automatic' },
});
