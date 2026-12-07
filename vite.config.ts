import { defineConfig } from 'vite';

// The demo: `npm run dev` serves it, `npm run demo:build` builds it into demo-dist for the smoke test
export default defineConfig({
  root: 'demo',
  build: { outDir: '../demo-dist', emptyOutDir: true },
  esbuild: { jsx: 'automatic' },
});
