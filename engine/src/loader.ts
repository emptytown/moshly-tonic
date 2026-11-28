// Loads the Tonic engine (essentia.js WASM). Only workers import this; each app creates its worker lazily.
// The .wasm itself is fetched by the glue code on first use, then served from the browser cache (immutable, hashed name).
import wasmUrl from 'essentia.js/dist/essentia-wasm.web.wasm?url';
import EssentiaWASM from 'essentia.js/dist/essentia-wasm.web.js';
import Essentia from 'essentia.js/dist/essentia.js-core.es.js';
/// <reference path="./essentia.d.ts" />
import type { EssentiaLike } from './types';

let ready: Promise<EssentiaLike> | null = null;

export function loadEssentia(): Promise<EssentiaLike> {
  ready ??= (async () => {
    const wasm = await EssentiaWASM({ locateFile: () => wasmUrl, print: () => {}, printErr: () => {} });
    return new Essentia(wasm) as EssentiaLike;
  })();
  return ready;
}
