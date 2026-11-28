import { createRequire } from 'node:module';
import type { EssentiaLike } from '../../scripts/oracle/pipeline';

const require = createRequire(import.meta.url);
let cached: EssentiaLike | null = null;

/** Essentia in Node: the UMD build embeds the WASM, so tests need no network and no file fetch. */
export async function nodeEssentia(): Promise<EssentiaLike> {
  if (cached) return cached;
  const mod = require('essentia.js/dist/essentia-wasm.umd.js');
  const wasm = mod.EssentiaWASM ?? mod;
  const { default: Essentia } = await import('essentia.js/dist/essentia.js-core.es.js');
  cached = new Essentia(wasm) as EssentiaLike;
  return cached;
}
