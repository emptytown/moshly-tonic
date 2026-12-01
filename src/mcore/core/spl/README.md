# SPL core (for "Pressure")

Sound-level maths for a live-sound tool that keeps a show under a limit (e.g. 100 dB(A) LAeq) by suggesting which frequency bands to lower instead of the master fader. Plain TypeScript, no dependencies, same contract as the rest of `src/mcore/core/`.

| File | Gives |
|---|---|
| `weighting.ts` | A, C and Z weightings as streaming digital filters at any sample rate (first-order sections, bilinear transform with pre-warped poles at 20.6, 107.7, 737.9 and 12194 Hz, 0 dB at 1 kHz), plus the analytic curves |
| `levels.ts` | Time weightings F (125 ms) and S (1 s), Leq of a block, running Leq, sliding Leq (e.g. LAeq,15min), peak (LCpeak on C-weighted input), `calibrationOffsetDb` (dBFS to dB SPL) and conversions. Float64, Kahan sums |
| `bands.ts` | 1/1 and 1/3-octave bands (IEC 61260-1 base-10 design) by Welch FFT power summation, per-bin weighting, energy shares p_i |
| `advice.ts` | dL = 10 log10(1 - p_i (1 - 10^(-g/10))): `effectOfCut`, `cutNeeded`, `maxDropOf`, `planCuts` (greedy from the largest A-weighted share, capped cuts), `effectOfCuts` |

A pipeline: samples -> `WeightingFilter('A')` -> `RunningLeq` / `SlidingLeq` / `TimeWeighting` for LAeq and LAF; samples -> `bandPowers(..., { weighting: 'A' })` -> `energyShares` -> `planCuts(shares, currentLAeq - limit, maxCutDb)`.

Accuracy measured in `tests/unit/spl-weighting.test.ts`: the digital A and C filters stay within 0.85 dB (44.1 kHz) and 0.70 dB (48 kHz) of the analytic curves from 10 Hz to 10 kHz; above that the bilinear transform pulls the response down near Nyquist (about -3.9 dB at 16 kHz at 44.1 kHz). Band analysis limits (rectangular bin-sum edges, thin low bands) are listed in `bands.ts`.

## Not certified

These implementations follow the published designs but are **not certified** and make **no IEC 61672 Class 1 or Class 2 claim** (nor any IEC 61260 class). Present readings as indicative, calibrated against a reference meter. Real use needs a calibrated measurement microphone (phone mics roll off at low frequencies), a calibration offset set with an acoustic calibrator, and the browser's echo cancellation, noise suppression and automatic gain control switched off (`echoCancellation`, `noiseSuppression`, `autoGainControl` set to `false` in the getUserMedia constraints). Check local regulation for the limit and its averaging time.

## References

- IEC 61672-1:2013, Electroacoustics - Sound level meters - Part 1: Specifications (paid; frequency and time weightings).
- IEC 61260-1:2014, Electroacoustics - Octave-band and fractional-octave-band filters - Part 1: Specifications (paid; base-10 band design).
- ANSI S1.11 (octave and fractional-octave filters) and ANSI S1.42 (frequency weightings).
- Rimell, A. N., Mansfield, N. J. & Paddan, G. S. (2015), "Design of digital filters for frequency weightings (A and C) required for risk assessments of workers exposed to noise", Industrial Health 53(1):21-27, open access.

Written from the published formulas; no code taken from any project.
