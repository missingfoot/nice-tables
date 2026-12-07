import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/index.ts', react: 'src/react.tsx' },
  format: ['esm'],
  dts: true,
  clean: true,
  target: 'es2022',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'],
  onSuccess: async () => {
    copyFileSync('src/tables.css', 'dist/style.css');
    // The React components use hooks: mark them for React Server Components (Next.js and the like)
    const react = readFileSync('dist/react.js', 'utf8');
    if (!react.startsWith('"use client"')) writeFileSync('dist/react.js', `"use client";\n${react}`);
  },
});
