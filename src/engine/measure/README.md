# Measurement core (Tonic Engine)

The measurement core of the future Moshly sound-system alignment app: dual-channel FFT analysis of a **reference** signal
(what was sent to the system, e.g. the console feed or a generated stimulus) against a **measurement** microphone. It follows
the engine contract (`../README.md`): plain TypeScript, no dependencies, no DOM, network or storage, deterministic, nothing
imported from outside `src/engine`. Inputs are sample arrays and a sample rate; outputs are plain arrays and numbers.

Every module is written from the published formulas (textbooks and papers listed below). No code was taken from other projects.

## What each piece does

| File | Gives | Notes |
|---|---|---|
| `spectra.ts` | `crossSpectra` (Welch: Hann, 50 % overlap, any power-of-two size), `h1`, `h2`, `coherence`, `transferFunction` (magnitude, dB, wrapped and unwrapped phase), `wrapPhase`, `unwrapPhase` | H1 = Gxy/Gxx is unbiased with noise at the microphone (the live case); H2 = Gyy/Gyx with noise at the input. γ² = \|Gxy\|²/(Gxx·Gyy) = SNR/(1+SNR) per bin = \|H1\|/\|H2\|. |
| `delay.ts` | `gccPhat` (whitened cross-spectrum, zero-padded inverse FFT, parabolic peak, polarity), `phaseSlopeDelay` (coherence-weighted least squares on unwrapped phase, optional fixed intercept) | Both return seconds, samples and a confidence. Phase slope also returns the phase intercept φ0 (polarity / all-pass) and a standard error. |
| `impulse.ts` | `logSweep` (exponential sine sweep and its inverse filter), `deconvolve`, `harmonicLeadSeconds`, `convolve`, `irFromTransfer` | Harmonic distortion lands L·ln k before t = 0 (explained in the file). `irFromTransfer` gives the IR of H1 by inverse FFT, with optional coherence gating. |
| `smoothing.ts` | `smoothPower`, `smoothComplex` at 1/3, 1/6, 1/12, 1/24, 1/48 octave (any 1/b) | Power smoothing for magnitude views, complex smoothing for phase (it cancels late reflections). |
| `phase.ts` | `minimumPhase` (folded real cepstrum), `excessPhase`, `groupDelay` (−dφ/dω), `splitEqable` | Decision aid: minimum-phase part is EQ-able, excess phase (after removing the bulk delay) is not. |

## How the pieces fit in the app

1. Find the delay between reference and microphone: `gccPhat` broadband (coarse and fine), then refine or check with
   `phaseSlopeDelay` over the band of interest.
2. Delay the reference by that amount, then compute `crossSpectra` and `transferFunction` (H1). Without this step the Hann
   window decorrelates the two channels: a 255-sample offset in a 4096-sample frame lowers \|H1\| by about 2.5 % (measured in
   `tests/unit/measure-impulse.test.ts`; 0.15 % with a 16384 frame).
3. Blank or fade bins with low coherence; smooth magnitude with `smoothPower`, phase with `smoothComplex`.
4. For subwoofer/main alignment, compare phase and phase slope in the crossover band; `phaseSlopeDelay` separates "delay"
   (τ) from "polarity or all-pass" (φ0).
5. Before suggesting EQ, run `splitEqable`: only the minimum-phase, coherent part is worth equalising.

## Measured behaviour (from the tests)

- GCC-PHAT, broadband: sub-microsecond error on integer and fractional delays at 0 dB SNR.
- Subwoofer band (30–120 Hz), pure delay: GCC-PHAT is about 2× more precise than a phase-slope fit with a free intercept,
  because in a narrow band slope and intercept are nearly collinear. Fixing the intercept (φ0 = 0) makes phase slope the most
  precise. With a 90° phase offset in the band (what a crossover or all-pass does), GCC-PHAT is pulled off by about 3 ms
  (a quarter period at 75 Hz), while the free phase-slope fit stays within about 15 µs and reports φ0 ≈ −90°. In practice:
  use GCC-PHAT for the arrival and phase slope to decide between delay and polarity/all-pass.
- A single reflection weaker than the direct sound gives a minimum-phase comb (fully EQ-able in theory); a reflection louder
  than the direct sound does not, and `splitEqable` flags its notches.

## Vocabulary (generic terms only)

Dual-channel FFT, transfer function, H1 / H2 estimators, magnitude-squared coherence, impulse response, exponential (log)
sine sweep, inverse filter, GCC-PHAT, phase slope, group delay, minimum phase, excess phase, fractional-octave smoothing,
multi-time-window analysis. Never name commercial measurement products or their trademarked feature names in the code, the
UI or the marketing of the app.

## References

- J. S. Bendat, A. G. Piersol, *Random Data: Analysis and Measurement Procedures* (Wiley), and *Engineering Applications of
  Correlation and Spectral Analysis*: Welch averaging, H1/H2, coherence, random errors.
- P. D. Welch, "The use of fast Fourier transform for the estimation of power spectra", IEEE Trans. Audio Electroacoust. 15(2), 1967.
- A. Farina, "Simultaneous measurement of impulse response and distortion with a swept-sine technique", AES 108th Convention,
  preprint 5093, 2000; and "Advancements in impulse response measurements by sine sweeps", AES 122nd Convention, 2007.
- C. H. Knapp, G. C. Carter, "The generalized correlation method for estimation of time delay", IEEE Trans. ASSP 24(4), 1976.
- A. V. Oppenheim, R. W. Schafer, *Discrete-Time Signal Processing* (Prentice Hall): real cepstrum, minimum-phase reconstruction.
- P. D. Hatziantoniou, J. N. Mourjopoulos, "Generalized fractional-octave smoothing of audio and acoustic responses", JAES 48(4), 2000.

## Legal checks before shipping the alignment app

This is not legal advice. It lists what the research (`docs/research-2026-11.md`) flagged for a professional to check.

- **Patents.** Two were flagged and need a freedom-to-operate search by a patent attorney before release, in every market
  where the app ships:
  - **US 9,596,553** ("Apparatus and method for performing an audio measurement sweep"; its full text was not read during
    the research). The Farina 2000 exponential sweep itself is published prior art, but
    variants (sweep shapes, synchronisation, distortion separation) may be claimed.
  - **EP 4264959 A1** (controls for subwoofer phase alignment). Check before shipping any automatic or guided sub-alignment
    control.
  - Also have the attorney look at multi-time-window analysis and automatic alignment/EQ suggestion features, which the
    research marked as areas with active patenting.
- **Trademarks.** Do not use the names, feature names, logos or look of commercial measurement tools in the app, its store
  listing or its marketing; use the generic vocabulary above.
- **Standards that must be bought.** Claims of conformance (e.g. IEC 61672 sound level meters, IEC 61260 octave and
  fractional-octave filters, ISO 3382 room acoustics) require the purchased standards and testing against them. Until
  then, make no conformance or class claims.
- **Code provenance.** Keep writing from papers and textbooks. Never copy code from GPL or AGPL projects into this folder.
