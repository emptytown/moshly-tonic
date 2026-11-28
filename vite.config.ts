import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [preact()],
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 700, // the worker chunk carries the engine; the initial bundle has its own budget (scripts/size.mjs)
  },
  // The worker is plain TypeScript (the Tonic Engine): an ES module worker, no WASM, no eval.
  worker: { format: 'es' },
});
