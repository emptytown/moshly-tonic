# MCore

MCore is the Moshly audio and music analysis engine (not the app: the app is Tonic). It started as the analysis of Tonic and is a library, so other Moshly apps can reuse it (a first candidate: a level and frequency tool for live sound, "Pressure"). It is the part of Tonic that is **ours**: plain TypeScript, no dependencies.

**To reuse it, copy this folder (`src/engine/`) whole.** Nothing outside it is needed, and `tests/unit/engine-boundary.test.ts` fails if that stops being true.

## Contract

- No DOM, no network, no storage, no UI framework, no decoder or player. Runs in a browser tab, a Web Worker or Node.
- Deterministic: the same samples in give the same numbers out.
- It never imports third-party analysis code (`tests/unit/provenance.test.ts`, `tests/unit/engine-boundary.test.ts`). A reference extractor is used only in development, outside this folder, to compare against.
- Input is mono `Float32Array` samples and their sample rate (decode and mix down in the app). Output is plain data.

## What is inside

| Area | Files | Gives |
|---|---|---|
| Signal | `fft.ts`, `window.ts`, `spectral.ts`, `spectrogram.ts`, `loudness.ts` | FFT, windows, spectral peaks and centroid, a log-band spectrogram, ITU-R BS.1770 loudness (K-weighting, gating) |
| Pitch | `chroma.ts`, `pitch.ts` | Chroma by harmonic explanation of spectral peaks (a note is credited for the partials it explains, not for each partial), tuning estimate, bass chroma, stiff-string option |
| Tempo | `tempo.ts` | Onset strength in log bands, autocorrelation scored on a comb of the period's multiples, log-normal octave prior |
| Whole analysis | `analyse.ts` | Everything above on one region, as `AnalysisResult` |
| Key | `key.ts`, `function.ts`, `calibration.ts`, `conformal.ts` | 24-key ranking by profile ensemble, harmonic-function evidence (V -> I), calibrated confidence, conformal prediction sets |
| Chords | `chords.ts` | Key-aware chord path by Viterbi over triads |
| Theory | `theory.ts`, `classify.ts` | Scales and modes, Camelot, transpositions, scale-by-goal, material classification |
| Types | `types.ts` | `ChromaFeatures`, `AnalysisResult` (schema `tonic.result/1`) |
| SPL | `spl/weighting.ts`, `spl/levels.ts`, `spl/bands.ts`, `spl/advice.ts` | A/C/Z weighting filters, F/S time weighting, Leq/LAeq (running, sliding), LCpeak, calibration offset, 1/1 and 1/3-octave bands, "lower band i by g dB" advice. Not certified, see `spl/README.md` |

`index.ts` is the public surface: import from there.

```ts
import { extractChromaOwn, estimateKey, stepsOf, estimateChordsInKey, meanChroma, DEFAULT_KEY_OPTIONS, CONFORMAL_Q } from './engine';

const f = extractChromaOwn(mono, sampleRate);                       // chroma per frame, tuning, bass chroma
const steps = stepsOf(estimateChordsInKey(f.chroma, f.frameSeconds, { tonic: 0, mode: 'major' }, { offKeyPenalty: 0 }));
const key = estimateKey(meanChroma(f.chroma, f.energy), 5, { bass: meanChroma(f.bass, f.energy), steps },
  { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl'], compress: 0.5, conformalQ: CONFORMAL_Q.own });
```

## The whole analysis

`analyse(input)` (`analyse.ts`) runs everything on a region and returns `AnalysisResult` (schema `tonic.result/1`), with `engine: { name: 'mcore', version }`. Tempo is `tempo.ts` (onset strength, comb autocorrelation, octave prior). Decoding, recording, the worker, the UI and plan logic are app code on purpose.

## Rules for changing it

Evidence first: a change to the key, chord or chroma stages is measured with `scripts/eval/` (synthetic corpora, the jazz/classical corpus, the real-song harness) and the numbers go in `docs/own-engine.md`. Calibration constants are written by `pnpm eval:calibrate` and `pnpm eval:conformal`, never by hand.
