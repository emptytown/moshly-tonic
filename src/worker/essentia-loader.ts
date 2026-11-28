// The WASM glue and the engine are only imported by the worker, which is created when the first file is dropped.
// The .wasm itself is fetched by the glue code on first use, then served from the browser cache (immutable, hashed name).
import wasmUrl from 'essentia.js/dist/essentia-wasm.web.wasm?url';
import EssentiaWASM from 'essentia.js/dist/essentia-wasm.web.js';
import Essentia from 'essentia.js/dist/essentia.js-core.es.js';
import type { EssentiaLike } from '../analysis/pipeline';

let ready: Promise<EssentiaLike> | null = null;

export function loadEssentia(): Promise<EssentiaLike> {
  ready ??= (async () => {
    const wasm = await EssentiaWASM({ locateFile: () => wasmUrl, print: () => {}, printErr: () => {} });
    return new Essentia(wasm) as EssentiaLike;
  })();
  // A failed load (offline for a moment, blocked fetch) must not be remembered: the next analysis gets a fresh try.
  ready.catch(() => { ready = null; });
  return ready;
}
