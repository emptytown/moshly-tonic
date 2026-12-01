import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [preact()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0, // the WASM must stay a separate, cacheable file
    sourcemap: false,
    chunkSizeWarningLimit: 700, // the worker chunk carries the audio core; the initial bundle has its own budget (scripts/size.mjs)
  },
  // Classic (IIFE) worker on purpose: the essentia WASM glue only detects a worker via importScripts,
  // which module workers do not have.
  worker: { format: 'iife' },
});
