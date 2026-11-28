# Tonic Engine

The audio and music analysis of Tonic as a library, so other Moshly apps can reuse it (a first candidate: a level and frequency tool for live sound, "Pressure"). It is the part of Tonic that is **ours**: plain TypeScript, no dependencies.

**To reuse it, copy this folder (`src/engine/`) whole.** Nothing outside it is needed, and `tests/unit/engine-boundary.test.ts` fails if that stops being true.

## Contract

- No DOM, no network, no storage, no UI framework, no decoder or player. Runs in a browser tab, a Web Worker or Node.
- Deterministic: the same samples in give the same numbers out.
- It never mentions or imports Essentia or any third-party analysis code (`tests/unit/provenance.test.ts`). Essentia is used outside this folder, only as a reference to compare against.
- Input is mono `Float32Array` samples and their sample rate (decode and mix down in the app). Output is plain data.

## What is inside

| Area | Files | Gives |
|---|---|---|
| Signal | `fft.ts`, `window.ts`, `spectral.ts`, `spectrogram.ts`, `loudness.ts` | FFT, windows, spectral peaks and centroid, a log-band spectrogram, ITU-R BS.1770 loudness (K-weighting, gating) |
| Pitch | `chroma.ts`, `pitch.ts` | Chroma by harmonic explanation of spectral peaks (a note is credited for the partials it explains, not for each partial), tuning estimate, bass chroma, stiff-string option |
| Key | `key.ts`, `function.ts`, `calibration.ts`, `conformal.ts` | 24-key ranking by profile ensemble, harmonic-function evidence (V -> I), calibrated confidence, conformal prediction sets |
| Chords | `chords.ts` | Key-aware chord path by Viterbi over triads |
| Theory | `theory.ts`, `classify.ts` | Scales and modes, Camelot, transpositions, scale-by-goal, material classification |
| Types | `types.ts` | `ChromaFeatures`, `AnalysisResult` (schema `tonic.result/1`) |

`index.ts` is the public surface: import from there.

```ts
import { extractChromaOwn, estimateKey, stepsOf, estimateChordsInKey, meanChroma, DEFAULT_KEY_OPTIONS, CONFORMAL_Q } from './engine';

const f = extractChromaOwn(mono, sampleRate);                       // chroma per frame, tuning, bass chroma
const steps = stepsOf(estimateChordsInKey(f.chroma, f.frameSeconds, { tonic: 0, mode: 'major' }, { offKeyPenalty: 0 }));
const key = estimateKey(meanChroma(f.chroma, f.energy), 5, { bass: meanChroma(f.bass, f.energy), steps },
  { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl'], compress: 0.5, conformalQ: CONFORMAL_Q.own });
```

## Not in the engine yet

Tempo (the app still uses a third-party rhythm extractor for it: an own tempo estimator is the open piece before the app can ship without it) and the whole-analysis pipeline (`src/analysis/pipeline.ts`, which wires the pieces and still calls that extractor). The decoding, recording, worker, UI and plan logic are app code on purpose.

## Rules for changing it

Evidence first: a change to the key, chord or chroma stages is measured with `scripts/eval/` (synthetic corpora, the jazz/classical corpus, the real-song harness) and the numbers go in `docs/own-engine.md`. Calibration constants are written by `pnpm eval:calibrate` and `pnpm eval:conformal`, never by hand.
