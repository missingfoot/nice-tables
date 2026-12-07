import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The demo: `npm run dev` serves it, `npm run demo:build` builds it into demo-dist for the smoke test
export default defineConfig({
  root: 'demo',
  build: {
    outDir: '../demo-dist',
    emptyOutDir: true,
    rollupOptions: { input: { main: resolve(__dirname, 'demo/index.html'), bench: resolve(__dirname, 'demo/bench.html') } },
  },
  esbuild: { jsx: 'automatic' },
});
