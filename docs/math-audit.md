# Mathematical audit of the Tonic engine

Branch `acoustics-review`. Every number below is reproducible: the scripts are in `scripts/audit/` (`npx tsx scripts/audit/<name>.ts`).
Conventions: sr = 44 100 Hz, N = 8192 (bin = 5.383 Hz), hop 4096, Blackman-Harris window, A4 = 440 Hz.

| Script | Component |
|---|---|
| `loudness-audit.ts`, `loudness-real.ts` | 1 loudness |
| `window-fft-audit.ts` | 2 window, FFT |
| `peaks-audit.ts` | 3 peak picking, bass resolution |
| `tuning-audit.ts` | 4 tuning estimate |
| `harmonic-audit.ts` | 5 harmonic explanation |
| `key-conformal-audit.ts` | 6 key, calibration, conformal; 7 Viterbi, function |

## 1. `loudness.ts` (ITU-R BS.1770-4)

**Claim.** K-weighting for any sample rate, 400 ms blocks with 75 % overlap, absolute gate -70 LUFS, relative gate -10 LU, offset -0.691, L and R weights 1.

**Theory.** BS.1770-4 gives the 48 kHz biquads as tables and the analogue prototype (shelf: f0 = 1681.974 Hz, G = +3.9998 dB, Q = 0.7072; RLB high pass: f0 = 38.135 Hz, Q = 0.5003). For another rate the coefficients are the bilinear transform of the same analogue filter with pre-warping `K = tan(pi f0 / sr)` (the form used in the code, from the same derivation as the RBJ cookbook and the reference implementations of BS.1770-4 Annex 1 notes). Mean square of a block is the sum over channels of the channel mean squares; loudness `L = -0.691 + 10 log10(sum_i G_i z_i)`. The -0.691 is minus the K-filter gain at about 997 Hz in dB (+0.691), so a 997 Hz sine of RMS x dBFS has loudness x LUFS per channel.

**Evidence** (`loudness-audit.ts`).
- The coefficients are **recomputed per sample rate**, not reused. At 48 kHz they equal the standard's Table 1 and 2 values to 9e-16.
- Magnitude response (dB), analogue prototype / engine 44.1 kHz / engine 48 kHz / standard table:
  100 Hz -1.177 / -1.130 / -1.133 / -1.133; 1 kHz 0.660 / 0.700 / 0.698 / 0.698; 4 kHz 3.919 / 3.973 / 3.968 / 3.968; 10 kHz 3.998 / 4.046 / 4.042 / 4.042.
  The 44.1 kHz response is within 0.005 dB of the 48 kHz one at every tested frequency (the pre-warp makes the digital filter hit the analogue corner frequencies exactly); the constant 0.04 dB gap to my analogue formula is the reference's own convention, shared by the table. At 997 Hz the gain is 0.6938 dB at 44.1 kHz (0.6910 at 48 kHz): +0.003 LU bias, irrelevant.
- 997 Hz sine, -23 dBFS peak in both channels: -22.997 LUFS (44.1 kHz), -23.000 (48 kHz). One channel only: -3.01 LU lower; the same signal on both channels: +3.010 dB (dual mono, as the standard says).
  The brief expected -23.0 LUFS for -20 dBFS; that is a slip in the expectation: -20 dBFS peak is -23.01 dBFS RMS per channel, +3.01 dB for two channels = -20.0 LUFS, which is what the engine returns. EBU Tech 3341 case 1 is -23.0 LUFS because its channels are at -23 dBFS peak... the test above reproduces it.
- Gating: 20 s at -20 LUFS then 20 s 20 dB lower: result -20.03 (the quiet half is rejected by the relative gate, as it must). 20 s at -20 and 20 s at -26 LUFS (both kept): -22.034 vs theory 10 log10((10^-2 + 10^-2.6)/2) = -22.03. The relative gate is computed from the power mean of the absolutely gated blocks (correct, not a mean of LUFS values).
- Real files (90 s of six songs) against Essentia `LoudnessEBUR128`: engine is 0.01 to 0.10 LU higher (0.013, 0.063, 0.066, 0.087, 0.096, 0.104), inside the +-0.1 LU tolerance that EBU Tech 3341 allows for meters; the per-file scatter points at block alignment/gating details of the reference, not at the filter.

**Caveats.** The trailing partial 100 ms segment is dropped (the standard pads nothing either); the file is not sample-rate checked, so a 96 kHz input also works because the filters are recomputed. Only integrated loudness is implemented (no true peak, no loudness range). The pipeline itself still calls Essentia for loudness; `loudness.ts` is not on the product path.

**Verdict: CORRECT.**

## 2. `window.ts`, `fft.ts`

**Claim.** `blackmanHarris62` = 3-term window `0.44959 - 0.49364 cos + 0.05677 cos(2x)` (Harris 1978), -62 dB side lobes.

**Theory.** Harris (1978) Table: the minimum 3-term window has a0 = 0.44959, a1 = 0.49364, a2 = 0.05677, peak side lobe about -61 dB, side-lobe fall-off 6 dB/oct. The exact minimum **4**-term window is the other one (0.35875, 0.48829, 0.14128, 0.01168; -92 dB), and a 3-term one with -67 dB exists too (0.42323, 0.49755, 0.07922). So the name and the comment are consistent: this is the 3-term one, not an inexact 4-term.

**Evidence** (`window-fft-audit.ts`, window sampled with 16x zero padding):

| window | coherent gain | ENBW (bins) | scalloping at 0.5 bin | max side lobe | -3 dB width (bins) |
|---|---|---|---|---|---|
| Hann | 0.5000 | 1.500 | -1.42 dB | -31.5 dB | 1.50 |
| BH 3-term (engine) | 0.44959 | 1.611 | -1.27 dB | -62.1 dB | 1.63 |
| BH 4-term | 0.35875 | 2.004 | -0.83 dB | -92.0 dB | 2.00 |

Coherent gain equals a0 as it must. The measured side lobe is -62.1 dB, so "-62" is right (Harris rounds to -61).
- FFT against a naive O(n^2) DFT on random input (n = 256): max abs error 1.2e-12. Parseval: sum|x|^2 = sum|X|^2 / n to six digits.
- `magnitude()` is **not** normalised: a bin-centred sine of amplitude A reads A * sum(w) / 2. Every consumer takes ratios to the maximum, so the scale never matters. The periodic window form (divide by n, not n - 1) is the right one for spectral analysis.

**Verdict: CORRECT.** (Comment could say "-61 dB, rounded to -62 by measurement"; cosmetic.)

## 3. `spectral.ts` peak picking and bass resolution

**Claim.** Parabolic interpolation on **log** magnitude (a, b, c = ln of the three bins), `p = 0.5 (a - c) / (a - 2b + c)`.

**Theory.** If the main lobe were Gaussian in frequency, ln|X| would be exactly a parabola and the log-parabolic (Gaussian) interpolation would be exact (Abe and Smith 2005; Smith, *Spectral Audio Signal Processing*). The 3-term BH main lobe is very close to Gaussian over +-1 bin, which is why log beats linear.

**Evidence** (`peaks-audit.ts`, random off-bin sine and random phase, 600 per band, cents):

| band | linear parabola max / rms | log parabola (engine) max / rms | BH ratio estimator (reference) |
|---|---|---|---|
| 40-80 Hz | 11.5 / 6.2 | **1.66 / 0.89** | 0.05 |
| 80-160 | 5.7 / 3.0 | 0.84 / 0.43 | 0.01 |
| 160-320 | 2.9 / 1.5 | 0.43 / 0.21 | 0.00 |
| 320-1000 | 1.4 / 0.6 | 0.21 / 0.08 | 0.00 |
| 1-5 kHz | 0.47 / 0.15 | 0.07 / 0.02 | 0.00 |

The engine's bias in bins is at most 0.0073 bin (at an offset of 0.3), i.e. 1.7 cents at 41 Hz. A lookup of (c - a)/(a + b + c) would make it ten times better, but nothing in the pipeline needs that: the estimator error is already 20 times below the +-40 cent tolerance.

**Resolution at low frequency.** One bin is 213 cents at 41.2 Hz (E1), 83 cents at 110 Hz, 21 cents at 440 Hz. Two sines of equal amplitude give two local maxima only when separated by **2.1 bins (11.3 Hz)** (2.3 bins for a 10 dB weaker neighbour). An interferer at 2 bins moves the estimate of an 82.4 Hz peak by up to 11.8 cents, at 3 bins by 1.4 cents, at 4 bins or more by 0.8 cents (the isolated-peak bias).
Consequences, with the criterion "neighbour partial at least 3 bins = 16 Hz away":

| interval | separation | reliable (>= 16 Hz) for f at least |
|---|---|---|
| fifth | 0.498 f | 33 Hz (everything) |
| major third | 0.260 f | 62 Hz |
| minor third | 0.189 f | 85 Hz |
| whole tone | 0.1225 f | 131 Hz |
| semitone | 0.0595 f | 271 Hz |

So a single bass line is measured correctly (E1 error under 2 cents) but **two simultaneous low notes closer than a minor third below about 85 Hz, or any bass note with a kick/synth tone within 16 Hz, merge into one peak**, and the frequency of the merged peak is a weighted compromise (up to 12 cents off at 2 bins, more at 1 bin). A bound on the harmonic tolerance in terms of frequency: tolerance must exceed estimator error `eps(f)` which is `<= 2` cents isolated and `<= 12` cents with a 2-bin neighbour; +-40 cents therefore holds with margin down to 41 Hz, even to about 30 Hz for interference at 1.5 bins (`eps ~ 1731 * 0.25 * bin / f` cents). The tolerance is not too small anywhere; it is rather **large** (it accepts 80 % of the log axis; harmonics 7, 11 and 13 sit -31, -49, +40 cents from the grid and are accepted as notes), see 5. Also `lowNote = 33` (A1, 55 Hz) is above E1 (41 Hz) and B0 (31 Hz), so the fundamentals of 5-string basses are never candidates; their 2nd harmonic gives the same pitch class, so the chroma is unaffected.

**Fragility.** `relThreshold` is applied to the global maximum of the whole spectrum including bins below `minHz` and DC. A DC offset or sub-40 Hz rumble 50 times stronger than a partial (a rare but real file defect) would silence every peak; computing the maximum over `[minHz, maxHz]` would remove the risk. The Float32 magnitude buffer costs nothing measurable.

**Verdict: CORRECT WITH CAVEAT** (bass merging below ~85 Hz for close intervals; global-max threshold).

## 4. `pitch.ts` `estimateTuningCents`

**Claim.** Circular mean of `2 pi * 12 log2(f / 440)`, accepted when `nEff r^2 >= 12` with `nEff = (sum m)^2 / sum m^2 / 10`.

**Theory.** For weights `m_i` and independent uniform phases, `E|sum m_i e^{i theta_i}|^2 = sum m_i^2`, so `|S|^2 / sum m^2 ~ Exp(1)` (Rayleigh); with `r = |S| / sum m` this is exactly `r^2 (sum m)^2 / sum m^2 = r^2 n_raw`. The code's statistic is that divided by 10, and the test `>= 12` is `P = exp(-12) = 6e-6` if the peaks are 10x fewer independent observations than counted.

**Evidence** (`tuning-audit.ts`, 2000 runs per cell).
- Fully independent peaks: 0 false positives (the factor 10 makes it far too cautious, `exp(-120)`).
- Peaks in a frame sharing one phase (the harmonic model), independent frames: exact when K = 10 peaks per frame; at K = 40 the effective sample is overcounted 4x and the false positive rate is **0.4 %** instead of 0.0006 %. The pipeline keeps up to 80 peaks per frame, so the "10" is an assumption about K, not a constant of nature.
- Sustained notes (70 % chance a frame repeats the previous phase, the situation of pads, drones, ringing chords, with 50 % frame overlap): **12 to 38 % false positives**: the test cannot see that adjacent frames are the same observation. In this case the "detection" is not an error about the music (the recording really clusters at that offset), but the offset it returns can be a property of one held note and not of the tuning reference.
- Power (true detune 10..50 cents, 8 cents jitter, 30 % noise peaks): 100 % detection and correct estimate from 100 frames (about 9 s) for every detune 10..50; 61-73 % with 30 frames (2.8 s).
- **Systematic bias of partials**: harmonics of an exactly 12-TET note sit at 0, 0, +2, 0, -13.7, +2, -31.2, 0, +3.9, -13.7, -48.7, +2, +40.5 cents (h = 1..13). With partials 1..20 and amplitude `h^-a`, `m = amp^0.5` (the engine's compress), a perfectly tuned recording is estimated at **-3.2 cents (a = 1), -2.6 (1.5), -2.0 (2)**. A constant -2 to -3 cent bias, mostly from partials 5 and 7. Harmless for a +-40 cent grid, but it means the reported tuning of a tuned song is not 0.
- The sign convention is consistent: positive = sharp, `midiHz(note, cents)` multiplies by `2^(cents/1200)`, and `tunedC4` as well.

**Verdict: CORRECT WITH CAVEAT.** The effective-sample correction is a defensible heuristic, not a derived size: right for 10 peaks per frame and independent frames, optimistic for 40+ peaks and badly optimistic for sustained material (12-38 % false alarm in the simulation). Because the output is clamped and the consequence is a shifted note grid that follows the dominant partials, the cost is small; a block bootstrap over ~1 s blocks or counting each note once would give a calibrated test.

## 5. `chroma.ts` harmonic explanation

**Claims and theory.**
- Tolerance conversion `(cents/1200) ln 2`: the match test is `|ln(f/hz)| <= tol`, and a ratio of `c` cents is `2^(c/1200)`, whose natural log is `(c/1200) ln 2`. Numerically `exp(tol) = 1.023374 = 2^(40/1200)`. **Correct.**
- Stiff string: `f_h = h f0 sqrt(1 + B h^2)` is Fletcher (1964), "Normal vibration frequencies of a stiff piano string", with `B = pi^3 E d^4 / (64 T L^2)`. **Correct.** Sharpening of partial h in cents is `1200 log2 sqrt(1 + B h^2)`: for B = 4e-4 (mid piano) partial 8 is 22 cents sharp, for B = 1.3e-3 already 40 cents at h = 6. `stiffnessAt` (x3.3 below MIDI 48, x1 to 71, x4 above) has the right U shape (bass and treble strings are stiffer relative to mid) but under-states the treble (piano B grows by roughly two orders of magnitude from mid to the top octave). It is **inert**: the default `inharmonicity` is 0.
- Weights `1/h^0.5`, 8 harmonics, greedy cancellation: a choice, not a theorem. It resembles iterative multi-pitch estimation (Klapuri 2003, iterative cancellation).

**Evidence** (`harmonic-audit.ts`, exact-frequency peak lists, compress 0.5, roots MIDI 36..60; share of chroma energy on pitch classes outside the chord).
- Octave and 12th ambiguity: for single notes, dyads (octave, fifth, major third) and triads **with 6 harmonics or a steep spectrum (tilt 2) the leak is 0 %**: the true fundamental always scores at least as much as its sub-multiples (it scores weight 1 on h = 1 where the octave below scores only on even harmonics). So the usual octave-below and 12th-below errors do not occur for ordinary spectra.
- **Defect found: partials above the 8th are not cancelled.** Only harmonics 1..8 of the chosen note are removed from the peak list. With 12 partials of amplitude `h^-0.5`, a single C credits **15 % of the chroma to G**; for an octave dyad at tilt 1 the mean is 23.8 % wrong (worst root 37 %); triads 6-19 %. Mechanism: the 9th and 12th partials of C (= D5-ish and G6) are matched by G's 6th and 8th harmonics, two matches that outscore the 0.15 stop ratio. Real instruments (guitar, piano, voice, brass) have well over 8 audible partials, so this feeds the dominant (G in C) and the supertonic into every chroma, in the direction that blurs major vs mixolydian and C vs G major.
- **Fix, opt-in** (`cancelHarmonics`, new option of `OwnChromaOptions`): after a note is explained, partials up to the n-th are removed too, without being scored. With 16 the same synthetic cases leak 0.0 % in every configuration of the test. The test in `tests/unit/engine-chroma.test.ts` ("cancelHarmonics = 16 ...") shows 15 % on G at the default (8) and 0 % at 16. **The default stays 8** because 16 lost a real song (section 9).
- Detune: a C major triad +35 cents analysed with tuning 0: chroma C/E/G = 0.44/0.34/0.22, with the correct tuning 0.39/0.35/0.26; the +-40 cent window absorbs the offset, so the tuning estimate matters mostly beyond +-30 cents.

**Verdict: CORRECT WITH CAVEAT** for tolerance and Fletcher; **WRONG in principle, not adopted** for the cancellation depth: the leak is real on synthetic spectra, but removing it cost one of 13 real songs (section 9), so the engine default is unchanged and the fix is an opt-in option.

## 6. `key.ts`, `calibration.ts`, `conformal.ts`

- **Profiles.** Krumhansl-Kessler major 6.35 2.23 3.48 2.33 4.38 4.09 2.52 5.19 2.39 3.66 2.29 2.88 and minor 6.33 2.68 3.52 5.38 2.60 3.53 2.54 4.75 3.98 2.69 3.34 3.17 match Krumhansl and Kessler (1982) Table. Temperley major 5.0 2.0 3.5 2.0 4.5 4.0 2.0 4.5 2.0 3.5 1.5 4.0 and minor 5.0 2.0 3.5 4.5 2.0 4.0 2.0 4.5 3.5 2.0 1.5 4.0 match Temperley (2005) (the Kostka-Payne based profiles). Rotation: `rotate(p, t)[i] = p[(i - t) mod 12]` puts `p[0]` on pitch class t; test: a KK major profile rotated to C, D, G, A returns that key with r = 1.000 (`key-conformal-audit.ts`). **Correct.**
- Correlation is Pearson on the 12-vector (mean removed, scale free), so the `compress` exponent only reshapes; the bass mix adds `0.25 * normalised bass chroma` to the normalised chroma, still sum-1, fine. The softmax at T = 0.1 turns a correlation gap 0.01/0.05/0.1/0.2 into odds 1.1/1.7/2.7/7.4:1; it is used only for the reported `score`, never for a decision. T is a presentation constant.
- **Calibration.** `marginCap = 0.5 + 0.5 min(1, margin/0.15)`: a two-way tie is right at most half the time (true for 2 candidates; with 3 or more near-tied keys the true chance is lower than 0.5, so the cap is optimistic in that case). Coefficients are fitted on synthetic data, as the file states; absolute probabilities on real music are unverified, only the ordering is claimed. One mismatch: `confidenceOf` is fed `margin = r0 - r1` of the *note* ranking but `strength` from the function-led winner when they disagree (capped at 0.5 afterwards, so harmless).
- **Conformal.** `k = ceil((n+1)(1-alpha))`, return the k-th smallest, Infinity if `k > n`: this is exactly the finite-sample split-conformal quantile (Vovk et al.; Lei et al. 2018). Simulation, 20 000 repetitions, alpha = 0.1: coverage 0.903 (n = 9), 0.900 (19), 0.902 (49), 0.906 (99), 0.899 (499); upper bound 0.9 + 1/(n+1); with a 60 % atom at score 0 (most clips have the top key right) 0.904, 0.899, 0.900, 0.897, 0.899: valid with ties. The naive `ceil(n(1-alpha))` at n = 10 covers only 0.818, so the `(n+1)` form matters. Set membership `top - r <= q` is equivalent to the score definition `s = r_top - r_true` (0 violations in 2000 random rankings). **Caveat of principle:** exchangeability between calibration and test clips is assumed; the constants (0.189 for the HPCP front-end, 0.050 for the own engine) come from synthetic clips, which are cleaner than real recordings, so the 90 % coverage on real music is a claim, not a guarantee. With 13 labelled real songs coverage cannot be checked (a binomial 95 % interval at n = 13 is 62-100 %). `estimateKey` falls back to the `hpcp` constant when the caller does not pass `conformalQ`: an own-engine result analysed that way gets a set about four times too wide (safe, not wrong).

**Verdict: CORRECT** (profiles, rotation, conformal quantile); **CORRECT WITH CAVEAT** (calibration constants synthetic; marginCap optimistic for multi-way ties).

## 7. `chords.ts` Viterbi, `function.ts`

- **Transition model.** Stay `log 0.5`; move `log(0.5/23)` to each of the other 23 states: row sums to 1. **Emission** `exp(20 cos)` is a pseudo-likelihood (not normalised over chroma space, but the normaliser is constant over states, so the argmax path is unaffected); the vocabulary prior `-1` per off-key chord is an additive log prior.
- **Is the path the MAP?** The implementation uses the global best previous state `bestPrev` for all "move" transitions instead of the best predecessor different from j. That is exact whenever staying is more probable than moving (`stay > (1-stay)/(S-1)`, i.e. `stay > 1/24`): if `bestPrev == j` then `score[j] + log(stay)` already beats any `score[i] + log(move)`. Test: 300 random chroma sequences, the engine path equals an independent full O(S^2) Viterbi in 300/300 cases. With `stay < 1/24` the shortcut would be inexact; the default 0.5 is safe, but `stay` is a public option with no guard.
- **Function score** `f = cadence/(steps-1) + 0.5 * inKey share + 0.5 * tonic share`, range about -0.5..+2 (observed for typical loops: -0.50 for the worst key to 0.77..1.23 for the true key). It is combined as `r + 0.1 f`. `r` (Pearson, 24 keys) differs between the top two keys by 0.01-0.15 (the calibration saturates at 0.15). `0.1 f` therefore moves at most 0.05-0.2 between a clearly functional key and a clearly non-functional one, and between competing keys such as C major vs its relative A minor by only 0.003-0.053 (measured on I-vi-IV-V, ii-V-I, vi-IV-I-V). So lambda = 0.1 acts as a **tie-breaker for gaps `< ~0.05`**, which is its design, and the observation "from 0.2 a real song gets worse" fits: at 0.2 the function term overrules margins up to 0.1, a region where notes are usually right. It is an empirical bound, not an artefact; but note that `inKey` re-uses the same pitch evidence as `r` (double counting) and that the cadence term is cancelled for relative pairs only by tonic share and cadence. The real-song evidence rests on 13 songs.
- **Time axis.** Frame f is stamped `f * hop / sr` but covers `[f hop, f hop + N)`, so its centre is 93 ms later; chord boundaries are therefore reported about 0.09 s early; windows of 1 s make this negligible for the chord vocabulary.

**Verdict: Viterbi CORRECT** (MAP given `stay > 1/24`); **function/lambda CORRECT WITH CAVEAT** (empirical, scale argument supports it, double counting).

## 8. Other findings

- **Aliasing / resampling.** The engine does not resample; decoding and resampling happen in the browser (Web Audio) or ffmpeg in the evaluation scripts, both with proper anti-alias filters. At 44.1 kHz peaks are limited to 5 kHz, far from Nyquist. Nothing to fix.
- Dropped `rms < 1e-4` frames (-80 dBFS) are silent frames in the chroma; fine.
- Hop 4096 with a 8192 window gives 50 % overlap; the BH window's ENBW is 1.61 bins, so adjacent frames are correlated (reason for the tuning test caveat).
- `spectralPeaks` keeps the strongest 80 peaks by magnitude: in a dense mix the 80 strongest below 5 kHz are dominated by bass/mid partials and the upper partials that the new cancellation removes may not be in the list; no harm.
- 44.1 kHz K-weighting is accurate to 0.005 dB against 48 kHz (section 1), so the loudness number does not depend on the rate.

## 9. Fix measured on real songs

`scripts/eval/real-set.ts --root <real>` on the 13 songs, own engine (the Essentia rows do not change):

- before (default, equals the committed default 8): `own key exact 12/13 (MIREX 94%)   chords: recall 83% precision 80% (11 songs)   BPM within 2%: 5/5`
- with `cancelHarmonics: 16`: `own key exact 11/13 (MIREX 90%)   chords: recall 82% precision 82% (11 songs)   BPM within 2%: 5/5`

The only song that flips is the E-flat major one, read as A-flat major (the dominant side of the leak was helping a 4-chord song whose first 40 s sit in A-flat); chord precision rose on two songs and recall fell on one. One song out of 13 is within noise statistically, but a fix that lowers the headline metric without a larger corpus to outweigh it is not adopted; the correct next step is to re-measure on a bigger real set, and then possibly retune `stopRatio` and the single-partial factor together with the deeper cancellation (they were tuned with the leak present).

## Verdict table

| # | Component | Verdict |
|---|---|---|
| 1 | K-weighting at 44.1 kHz (recomputed), gating, offset, mono | CORRECT |
| 2 | Blackman-Harris 3-term window, FFT, Parseval | CORRECT |
| 3 | Log-parabolic peak interpolation | CORRECT (<= 1.7 cents at 41 Hz) |
| 3b | Bass resolution and +-40 cent tolerance | CORRECT WITH CAVEAT (merges below ~85 Hz for third-sized intervals, 271 Hz for semitones) |
| 4 | Tuning estimate, `nEff` correction | CORRECT WITH CAVEAT (assumes 10 peaks/frame and independent frames; 12-38 % false alarms on sustained notes; -2..-3 cent partial bias) |
| 5a | Tolerance conversion, Fletcher formula | CORRECT |
| 5b | Greedy cancellation depth (partials above the 8th left behind) | WRONG on synthetic spectra; fix available as opt-in `cancelHarmonics: 16`, default unchanged because it lowers real-song key accuracy (12/13 to 11/13) |
| 6a | KK/Temperley numbers, rotation | CORRECT |
| 6b | Calibration, margin cap | CORRECT WITH CAVEAT (synthetic fit) |
| 6c | Conformal quantile and coverage | CORRECT (exchangeability caveat on real music) |
| 7a | Viterbi | CORRECT (MAP when stay > 1/24) |
| 7b | Function score and lambda 0.1 | CORRECT WITH CAVEAT (empirical, double counting) |

## Open risks, ranked by likely cost on real music

1. **Low-register merging and mutual interference** (section 3): in a real mix, bass plus kick plus low guitar chords put partials closer than 3 bins (16 Hz) below ~130 Hz; peak frequencies are wrong by up to 12+ cents and merged peaks are credited to one note. Bass pitch class (and the bass-weight mix, 25 % of the key vector) is the first thing to suffer. A longer frame for the bass band (16384 points, bin 2.7 Hz) is the standard remedy.
2. **Harmonic grid selectivity** (sections 4 and 5): +-40 cents accepts 80 % of the octave, so partials 7, 11, 13 (and stiff-string sharpening) are matched by some note; with the cancellation depth fixed, the remaining leak comes from these and from drum/noise peaks that look like lone partials (single-partial factor 0.5 only). Real spectra are inharmonic and noisy in ways the synthetic corpora do not reproduce.
3. **Synthetic calibration vs real music** (section 6): calibration, conformal and lambda constants come from synthetic corpora and 13 songs; the 90 % set coverage, the probabilities and lambda = 0.1 are unverified on the target distribution. Expect over-confidence in the first few hundred real labels.
4. Tuning false positives on sustained material (12-38 % in simulation) and a -2..-3 cent systematic bias: small effect on the grid.
5. Function-score double counting and the relative major/minor decision (only cadence and tonic share separate them).
6. Threshold relative to the global spectral maximum (DC/rumble), `stay < 1/24` unguarded, 93 ms frame-time offset: low probability, trivial cost.
