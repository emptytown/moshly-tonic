# Tonic engine (`engine/`)

The shared audio core of the Moshly apps. **Tonic** uses it directly; **Hz** and **LINEOUT** vendor a copy (see `emptytown/moshly-Hz`,
`scripts/sync-engine.mjs`) that a bot keeps up to date.

| File | What |
|---|---|
| `src/loader.ts` | Lazy loader of the essentia.js WASM build (fetched once, cached immutable). |
| `src/document-shim.ts` | Must be the **first import of any worker** that loads the engine (the WASM glue reads `document.currentScript`). |
| `src/types.ts` | `EssentiaLike`, the typed slice of essentia.js the apps use, and `dispose()` for WASM vectors. |
| `src/pitch.ts` | `PitchEngine`: real-time f0 (PitchYinFFT + harmonic refinement), periodicity, harmonicity, level. Used by Hz. |
| `src/fft.ts` | `FFT`: complex radix-2 FFT/IFFT in double precision. essentia.js 0.1.3 exposes magnitude spectra only (no complex FFT, no IFFT), so phase needs this. |
| `src/measure.ts` | Dual-channel measurement: `TransferAnalyzer` (averaged Gxx, Gyy, Gxy → H1 transfer function and coherence), `band()` (fractional-octave value with delay removal), `impulseResponse()`, `arrival()` (envelope peak, sub-sample), `findDelay()` (GCC-PHAT, for delay compensation). Used by LINEOUT. |
| `src/align.ts` | Two-source alignment: `readPair()` (phase difference, summation, reinforcing / partial / cancelling), `recommendAlignment()` (delay and polarity), `findCancellations()`, `steadyState()` waveforms. Used by LINEOUT. |
| `src/signals.ts` | Seeded `WhiteNoise` and `PinkNoise` (measurement excitation). |
| `src/calibration.ts` | Microphone calibration files (miniDSP, REW, Smaart style): parse, interpolate, apply. |
| `src/version.ts` | `ENGINE_VERSION`. Keep it equal to `package.json` (a test checks). |

The measurement core is pure TypeScript and does not load the WASM: an app that only measures never fetches essentia.js.
Its accuracy is checked in `tests/engine/measure.test.ts` against a virtual rig with known delays, filters and noise.

## Rules for changing the engine

1. Everything in `engine/src` must be **app-agnostic**: no imports from `src/` of either app, no DOM, no UI strings.
2. Bump `version` in `engine/package.json` **and** `ENGINE_VERSION` for every change apps should pick up
   (patch: fix or accuracy, minor: new API, major: breaking API).
3. Breaking changes: keep the old export for one minor version, or update Hz in the same week. The Hz bot only opens a PR
   when Hz's own tests and build pass on the new engine, so a break shows up as a failed bot run, not as a broken site.
4. `essentia.js` is pinned in the root `package.json`; the Hz sync copies the same version.
5. Run `pnpm test` (includes `tests/engine/`).

## How Hz is notified

`.github/workflows/notify-engine.yml` sends a `repository_dispatch` (`tonic-engine-updated`) to `emptytown/moshly-Hz` when
`engine/**` changes on the default branch. It needs the secret **`MOSHLY_DISPATCH_TOKEN`**: a fine-grained token limited to
`emptytown/moshly-Hz` with *Contents: read and write*. Without it the step is skipped and Hz still syncs daily.
