# Provenance: where our algorithms come from

**Rule: what ships to the user is our own code.** Essentia is used for one thing only: as a black-box oracle while we build and check our own engine
(it was the shipped engine until MCore replaced it end to end; it is now a development dependency only, never in the build). Nothing of Essentia's source is copied into `src/mcore/core/`, and nothing in `src/mcore/core/` may import it.

## Clean-room discipline

- Implement from the published reference (a paper, a standard, a textbook), never from Essentia's source. Compare against Essentia's **outputs** only, as one compares against a reference meter.
- Do not paste code, constants tables or comments from Essentia. If a number is needed, take it from the published source and say which one.
- Every new algorithm gets a line in the table below before it is merged. If you cannot name a public reference, say so; that is a flag, not a formality.
- `tests/unit/provenance.test.ts` fails if a copy of MCore reappears under `src/` or if anything under `src/` references Essentia; MCore checks its own provenance in moshly-modules (`tests/mcore-provenance.test.ts`).

This is an engineering discipline, not legal advice. Whether a given implementation is a derivative work is a question for a lawyer; the discipline above is what keeps the question easy to answer.

## References for the code in `src/mcore/core/` and the music analysis

| Piece | Public reference | Notes |
|---|---|---|
| FFT (`engine/fft.ts`) | Cooley and Tukey (1965), iterative radix-2 | Checked against a naive DFT and Parseval in tests |
| Windows (`engine/window.ts`) | Harris (1978), "On the use of windows for harmonic analysis with the DFT" | Hann, and the 3-term Blackman-Harris with -62 dB sidelobes; coefficients from Harris, written from memory: to be re-checked against the paper |
| Loudness (`engine/loudness.ts`) | ITU-R BS.1770-4, EBU R128 | K-weighting parameters and gating from the standard; checked against its reference values (997 Hz at -23 dBFS = -23 LUFS) |
| Spectral peaks and parabolic interpolation (`engine/spectral.ts`) | Smith, "Spectral Audio Signal Processing", quadratic interpolation of spectral peaks | log-magnitude parabola |
| Chroma by harmonic explanation (`engine/chroma.ts`) | Klapuri (2006), multiple fundamental frequency estimation by summing harmonic amplitudes, with iterative cancellation | Our variant; no code from any implementation |
| Tuning estimate (`analysis/chroma.ts`) | circular mean of the deviation of spectral peaks from the equal-tempered grid (Gomez, 2006, tuning estimation) | |
| Key profiles (`analysis/key.ts`) | Krumhansl and Kessler (1982); Temperley (2005) | Published numbers |
| Chord estimation (`analysis/chords.ts`) | triad templates with cosine similarity; Viterbi smoothing (Viterbi, 1967; chord HMMs as in Sheh and Ellis, 2003) | The key-aware prior is ours |
| Confidence calibration (`analysis/calibration.ts`) | logistic regression, cross-validated | Fitted by `pnpm eval:calibrate` |
| Conformal sets (`analysis/conformal.ts`) | split conformal prediction (Vovk et al.; Angelopoulos and Bates, 2021, tutorial) | |
| Spectrogram (`engine/spectrogram.ts`) | short-time Fourier transform with log-spaced bands | |
| Tempo (`engine/tempo.ts`) | Bello et al. (2005) onset detection tutorial (band-wise log spectral flux); Klapuri (1999) band split; autocorrelation with a comb over multiples (Scheirer 1998); log-normal tempo prior (Ellis 2007) | Written from the papers; checked against click tracks, synthetic songs and 6 confirmed real BPMs |
| Whole analysis (`engine/analyse.ts`) | composition of the pieces above | |
| Harmonic function (`engine/function.ts`) | Rameau (fundamental bass), Riemann (functions), jazz ii-V-I practice | Hand-written grammar |
| Music-theory tables (`analysis/theory.ts`, `music/explorer.ts`) | common-practice theory (scales, modes, Camelot wheel) | Hand-written; moods are convention |

## Where Essentia is still referenced

Nowhere under `src/`. Only development code: `scripts/oracle/` (the reference pipeline and HPCP adapter), the evaluation scripts, `tests/helpers/essentia-node.ts`, `tests/helpers/essentia.d.ts` and `tests/integration/engine-oracle.test.ts`. The build contains no WASM (`scripts/size.mjs` fails otherwise) and the e2e asserts it.
