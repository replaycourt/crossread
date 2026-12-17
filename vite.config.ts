// Static build for GitHub Pages (SPEC §9): `vite build` writes dist/ with index.html at the root and relative asset
// paths (base './'), so the demo runs from any static host or sub-path. Hash routing, no server.
// public/ is served as is: public/data/ (git-ignored, written only by `npm run prep`) and public/fonts/.
// Agents run their own dev servers with `npm run dev -- --port 518x --strictPort` (SPEC §12).
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root,
  base: './',
  publicDir: 'public',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    reportCompressedSize: true,
  },
  server: { host: '127.0.0.1', port: 5180, strictPort: true },
  preview: { host: '127.0.0.1', port: 4180, strictPort: true },
});
