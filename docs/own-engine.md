# Our own analysis engine

Goal: Moshly products own their analysis. Today the Tonic engine is Essentia (a C++ library compiled to WebAssembly, AGPL-3.0).
We are replacing it piece by piece with plain TypeScript in `src/engine/`: no WASM, no third-party DSP, evolvable by us.

## Rule: Essentia is the oracle, not the boss

Every piece we write is compared with Essentia on the same signals (`tests/integration/engine-oracle.test.ts`) and checked against published reference values
(`tests/unit/engine.test.ts`) before it replaces anything. Essentia is only a yardstick: when we disagree we find out why, we do not assume either side is right.
Essentia stays in the shipped bundle until every piece below is done and verified; then it becomes a dev-only dependency used by the oracle tests.

## Roadmap

| # | Piece | Status |
|---|---|---|
| 1 | FFT, windows, spectral peaks, centroid | done, tested (`src/engine/fft.ts`, `window.ts`, `spectral.ts`) |
| 2 | Loudness (BS.1770-4 / EBU R128) | done; matches the published reference values; within 0.1 LU of Essentia on stationary signals, 0.12 LU on dynamic music (cause not yet found; EBU Tech 3341 files still to test) |
| 3 | Chroma front-end (tuning, harmonic suppression, bass chroma) | next. Here we can do better than HPCP, not just copy it |
| 4 | Key (our profiles, learned from confirmed tracks) | needs real labelled audio (see below) |
| 5 | Tempo (onset strength, tempogram, octave-error handling) | after 3 |
| 6 | Chords and material type | chords reuse the chroma; material rules already ours |
| 7 | Switch the worker to the new engine, drop the WASM | only when 2 to 6 pass their gates; then licence and bundle are revisited |

## What we cannot do without real audio

Pieces 1, 2, 3, 5 can be built and checked against synthetic signals and the oracle. **Piece 4 cannot**: learning key profiles and measuring accuracy needs real tracks
with a trusted key. Synthetic corpora (`pnpm eval:synth`) only compare algorithm versions. Bring confirmed tracks and run `pnpm eval`; never use another program's guess as ground truth without saying so.

## Licence

The repository is AGPL-3.0 because it ships Essentia. Code we write is ours and can be relicensed by the copyright holders once Essentia is gone from the bundle; that is a decision for the owners, not for the tooling.
