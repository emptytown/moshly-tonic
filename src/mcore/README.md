# MCore

MCore is the Moshly audio and music analysis engine. It is not an app: **Tonic** and **Hz** are the apps that use it.

**Source of truth: this folder (`emptytown/moshly-modules`, `modules/MCore/`).** Apps carry a copy (Tonic: `src/mcore/`, updated with its `scripts/sync-mcore.sh`); change MCore here, then copy it into each app. `tests/` holds the boundary rules and a bridge test.

## Shape: one core, one bridge per app

```
core/            the one shared base: DSP, pitch, key, chords, tempo, loudness, SPL, measurement
bridges/tonic/   Tonic: a region of a file analysed at once (analyse → AnalysisResult, viability of a selection; its types)
bridges/hz/      Hz: real time, block by block (tuner, level meter, two-resolution RTA) and room / system measurement
index.ts         core, plus the bridges as namespaces (tonic, hz)
```

Rules (checked by `tests/unit/mcore-boundary.test.ts`):
- `core/` imports nothing from outside `core/`.
- Each bridge imports only `core/` and itself. **Bridges never import each other**: each app's needs stay its own.
- Nothing in MCore touches the browser or the runtime (no DOM, storage, network, audio devices): the app reads the
  microphone or decodes the file and hands MCore samples.
- A need shared by two apps moves into `core/`; a need of one app stays in its bridge.

## Contract

- No DOM, no network, no storage, no UI framework, no decoder or player. Runs in a browser tab, a Web Worker or Node.
- Deterministic: the same samples in give the same numbers out.
- It never imports third-party analysis code (`tests/unit/provenance.test.ts`, `tests/unit/mcore-boundary.test.ts`). A reference extractor is used only in development, outside this folder, to compare against.
- Input is mono `Float32Array` samples and their sample rate (decode and mix down in the app). Output is plain data.

## What is inside `core/`

| Area | Files | Gives |
|---|---|---|
| Signal | `fft.ts`, `window.ts`, `spectral.ts`, `spectrogram.ts`, `loudness.ts` | FFT, windows, spectral peaks and centroid, a log-band spectrogram, ITU-R BS.1770 / EBU R128 loudness: integrated, momentary and short-term maxima, loudness range (Tech 3342), true peak (4x oversampled) |
| Octave check | `octave.ts` | Whether a pitch is really an octave lower: the odd partials of f/2 (Goertzel) |
| Pitch | `chroma.ts`, `pitch.ts` | Chroma by harmonic explanation of spectral peaks (a note is credited for the partials it explains, not for each partial), tuning estimate, bass chroma, stiff-string option; `bassCoverage` (bass is key evidence only when a bass line sounds in at least half the frames) |
| Tempo | `tempo.ts` | Onset strength in log bands, autocorrelation scored on a comb of the period's multiples, log-normal octave prior; `loopTempo` for a file cut to whole bars (tempo from its length, checked by the attacks on the grid from the first sample) |
| Key | `key.ts`, `function.ts`, `calibration.ts`, `conformal.ts` | 24-key ranking by profile ensemble, harmonic-function evidence (V -> I), calibrated confidence, conformal prediction sets |
| Chords | `chords.ts` | Key-aware chord path by Viterbi over triads |
| Theory | `theory.ts`, `classify.ts` | Scales and modes, Camelot, transpositions, scale-by-goal, material classification |
| Types | `types.ts` | `ChromaFeatures` (Tonic's `AnalysisInput` / `AnalysisResult`, schema `tonic.result/1`, are in `bridges/tonic/types.ts`) |
| SPL | `spl/weighting.ts`, `spl/levels.ts`, `spl/bands.ts`, `spl/advice.ts` | A/C/Z weighting filters, F/S time weighting, Leq/LAeq (running, sliding), LCpeak, calibration offset, 1/1 and 1/3-octave bands, an RTA from two FFT lengths (long one for the bands below 200 Hz, `reliable` per band), "lower band i by g dB" advice. Not certified, see `spl/README.md` |
| Room | `room/physics.ts`, `room/decay.ts` | Speed of sound and delay with temperature, rectangular room modes, Schroeder frequency, critical distance, air absorption (ISO 9613-1), Sabine / Eyring; from an impulse response, ISO 3382-1 EDT, T20, T30, C50, C80, D50, Ts per octave (Schroeder integration with Lundeby truncation) |

`core/index.ts` is the core's public surface; the bridges have their own `index.ts`.

```ts
import { extractChromaOwn, estimateKey, stepsOf, estimateChordsInKey, meanChroma, DEFAULT_KEY_OPTIONS, CONFORMAL_Q } from './mcore/core';

const f = extractChromaOwn(mono, sampleRate);                       // chroma per frame, tuning, bass chroma
const steps = stepsOf(estimateChordsInKey(f.chroma, f.frameSeconds, { tonic: 0, mode: 'major' }, { offKeyPenalty: 0 }));
const key = estimateKey(meanChroma(f.chroma, f.energy), 5, { bass: meanChroma(f.bass, f.energy), steps },
  { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl'], compress: 0.5, conformalQ: CONFORMAL_Q.own });
```

## Tonic bridge: the whole analysis

`analyse(input)` (`bridges/tonic/analyse.ts`) runs everything on a region and returns `AnalysisResult` (schema `tonic.result/1`), with `engine: { name: 'mcore', version }`. Tempo is `tempo.ts` (onset strength, comb autocorrelation, octave prior). Decoding, recording, the worker, the UI and plan logic are app code on purpose.

## Hz bridge: real time

`hzFrame(time, spectrumDb, sampleRate, fftSize)` (`bridges/hz/live.ts`) turns one block of live samples and its spectrum (as a
browser AnalyserNode gives them) into a frame: peak and RMS in dBFS, the note (YIN on a low band, so a phone microphone that loses
the fundamental still reads E1, then the octave check) with Hz and cents, and third-octave levels; pass a longer FFT of the
same input as `lowSpectrum` for the bands below 200 Hz. `livePitch`, `noteOf` and `levelOf` are there too.

`HzMeter` (`bridges/hz/meter.ts`) is a level meter on the lines of IEC 61672-1, fed with each block's new samples: LAF and LAS
with maxima, LAeq, LCpeak and true peak, in dBFS plus a calibration offset. `roomReport(ir, sampleRate, dims?)`
(`bridges/hz/room.ts`) gives the ISO 3382 parameters per octave and the mid-frequency RT60, and with the room's dimensions its
modes below the Schroeder frequency and the critical distance; `alignmentDelay` sets a fill speaker's delay at the air temperature.

## Rules for changing it

Evidence first: a change to the key, chord or chroma stages is measured with `scripts/eval/` (synthetic corpora, the jazz/classical corpus, the real-song harness) and the numbers go in `docs/own-engine.md`. Calibration constants are written by `pnpm eval:calibrate` and `pnpm eval:conformal`, never by hand.
