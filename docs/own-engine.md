# Our own analysis engine

> **Rule (from the product owner): what ships is our own code only.** Essentia is a reverse-engineering oracle, not a dependency of the product.
> See `docs/provenance.md` for the clean-room discipline and the public reference behind each piece.

## Exit criteria: when Essentia leaves the shipped bundle

All of these on the confirmed real set (`scripts/eval/real-set.ts`) and the synthetic corpus, with Essentia still available as the oracle:

1. **Key:** our engine is right on every confirmed real song Essentia gets right (today Essentia 8/8, ours 7/8; the miss is the third on *Billie Jean*), and its conformal sets cover.
2. **Tempo:** our own tempo within 2 % of the confirmed BPM, octave-correct on the slow ballads (November Rain, Stairway), with a confidence that falls when the beat is absent.
3. **Loudness:** within 0.1 LU of the reference on the stationary signals, and the 0.12 LU gap on dynamic music explained.
4. **Chords:** at least Essentia's recall and precision.
5. **Bundle:** no `.wasm` in `dist/`, `essentia.js` moved to `devDependencies` (used only by the oracle tests and `scripts/eval`), `pnpm test` still green.

Only then does the licence question (the repository is AGPL-3.0 because it ships Essentia) go back to the owners.

Goal: Moshly products own their analysis. Today the Tonic engine is Essentia (a C++ library compiled to WebAssembly, AGPL-3.0).
We are replacing it piece by piece with plain TypeScript in `src/mcore/core/`: no WASM, no third-party DSP, evolvable by us.

## Rule: Essentia is the oracle, not the boss

Every piece we write is compared with Essentia on the same signals (`tests/integration/engine-oracle.test.ts`) and checked against published reference values
(`tests/unit/engine.test.ts`) before it replaces anything. Essentia is only a yardstick: when we disagree we find out why, we do not assume either side is right.
Essentia stays in the shipped bundle until every piece below is done and verified; then it becomes a dev-only dependency used by the oracle tests.

## Roadmap

| # | Piece | Status |
|---|---|---|
| 1 | FFT, windows, spectral peaks, centroid | done, tested (`src/mcore/core/fft.ts`, `window.ts`, `spectral.ts`) |
| 2 | Loudness (BS.1770-4 / EBU R128) | done; matches the published reference values; within 0.1 LU of Essentia on stationary signals, 0.12 LU on dynamic music (cause not yet found; EBU Tech 3341 files still to test) |
| 3 | Chroma front-end (tuning, harmonic explanation, bass chroma) | done, experimental (`src/mcore/core/chroma.ts`, `analyse(..., { chroma: 'own' })`). Each peak is explained by the fundamental that produces it. Measured, see below |
| 4 | Key (our profiles, learned from confirmed tracks) | needs real labelled audio (see below) |
| 5 | Tempo (onset strength, tempogram, octave-error handling) | **next, and required to drop Essentia**: today the shipped tempo is still Essentia's |
| 6 | Chords and material type | chords reuse the chroma; material rules already ours |
| 7 | Switch the worker to the new engine, drop the WASM | only when 2 to 6 pass their gates; then licence and bundle are revisited |

## What we cannot do without real audio

Pieces 1, 2, 3, 5 can be built and checked against synthetic signals and the oracle. **Piece 4 cannot**: learning key profiles and measuring accuracy needs real tracks
with a trusted key. Synthetic corpora (`pnpm eval:synth`) only compare algorithm versions. Bring confirmed tracks and run `pnpm eval`; never use another program's guess as ground truth without saying so.

## Licence

The repository is AGPL-3.0 because it ships Essentia. Code we write is ours and can be relicensed by the copyright holders once Essentia is gone from the bundle; that is a decision for the owners, not for the tooling.

## Chroma front-end: what was measured (synthetic corpus, so read with care)

| | Essentia HPCP | Own |
|---|---|---|
| Energy on the notes actually played (harmonic chords) | 80 % | 100 % (best case: perfectly harmonic partials) |
| Key, exact, held-out corpus, same key settings | 81 % | 80 % |
| Key, top 3, held-out corpus | 100 % | 100 % |
| 60 s of audio, chroma stage (Node) | ~1.35 s | ~0.33 s |
| WASM needed | yes (1.9 MB) | no |

So: parity in key accuracy, a cleaner chroma, 4x faster, no WASM. **Not** more accurate at key detection on this corpus. On the corpus the seed it was tuned on it looked better (86 % exact);
that was selection bias from picking the best of dozens of variants, and the held-out number is the honest one. Harmonic purity does not turn into key accuracy because the leakage of plain chroma is similar across keys
and the key profiles absorb it. Where it should matter is chords and dense mixes, which still need real audio to measure.

The own path uses Krumhansl-Kessler profiles with square-root compression (best on the tuning corpus; the held-out run confirms it is not worse). The confidence model was fitted for the Essentia path, so it is not refitted
yet; do not switch the default before `pnpm eval:calibrate` is run for the own path and a real-audio check has been made.

## Tried and rejected: scaling the bass chroma by bass presence

Hypothesis (raised by the user, who sent November Rain because long stretches have no bass guitar): the per-frame normalisation of the
bass chroma stretches faint low-register noise to full weight in frames without a bass. Fix tried: scale each frame's bass vector by
min(1, bassShare / 0.25), where bassShare is the part of the frame's salience below 250 Hz.

Result: no gain, so it was reverted. Synthetic corpus: unchanged for the own engine, +1 point (noise) for Essentia. Real songs (4): no key changed in
either engine. In the own engine the mean bass weight stays at ~0.99 even in November Rain, because the pianist's left hand supplies low notes: the bass
register is not empty. In the Essentia path the scaling lowered the weight (0.55 on Blur) and cut the confidence from 77 % to 42 % on a key that was right.

What does make November Rain harder is the music, not the missing bass: the song opens on IV (E) and spends long stretches on ii and vi, so the 5 s windows
disagree (50 %) and confidence is 62-69 % against 83-97 % on the D-major songs. Both engines still find B major.

Note for anyone comparing numbers: `analyse(..., { chroma: 'own' })` uses Krumhansl-Kessler profiles with square-root compression, while the default path uses
the Temperley + Krumhansl ensemble. The same song can therefore show different confidences in different scripts.

## The first real failure of the own chroma: Billie Jean (F# minor)

Seven confirmed songs: Essentia 7/7 keys, own chroma 6/7. On *Billie Jean* the own engine says F# major (74 %), with a conformal set {F# major} that misses; the confirmed key is F# minor.
Minor and major differ only by the third (A against A#), and the own engine loses the A: in the bass register A is 0.39 of the strongest note against 0.93 in Essentia, over the whole clip 0.50 against 0.68,
so A and A# tie at 0.50. The first hypothesis (the 5th harmonic of A, 550 Hz, lies on C#, 554 Hz, and the strong C# consumes those peaks first) is not verified.

`scripts/eval/own-variants.ts` tried ten variants on the seven real songs and a held-out synthetic corpus: harmonics 4 and 5, tolerance 25 cents, 10 notes per frame with a lower stop ratio, FFT 16384 (with and without 5 harmonics),
rolloff 0.25, no single-partial penalty, a lower peak floor. **None fixes Billie Jean** (6/7 in every case; synthetic exact stays between 77 % and 80 %). Two variants (harmonics 5, and FFT 16384 with 5 harmonics) widen the
conformal set slightly (mean size 1.14) and then cover 7/7, which says the sets were too tight, not that the key is right. With seven songs, picking among ten variants would also be overfitting, so nothing was changed.
Conclusion: the own chroma stays experimental; Essentia remains the default. A real fix needs a different idea for the third, not a parameter.

Blind tests with no chart (the user plays them, the video frames carry no information): *Sweet Dreams*, both engines C minor and 125.1 BPM, matching the published values from memory (unconfirmed, so not scored).

### Correction: the bass chroma was not the cause (Billie Jean)

The first hypothesis for the failure was that the own bass chroma loses the A (0.39 against 0.93). Setting the bass weight to 0, 0.1 and 0.25 gives the same result (F# major from the first 60 s, 8/9 real songs, 79.2 % synthetic): **the bass is not the cause.**
What does change the answer is how much of the song is analysed: the real-set scorer, which now builds the key from the chroma of **every window of the recording** (the truth is a property of the whole song), gets F# minor right with the own engine
(9/9 keys for both engines). On the first 60 s alone the own chroma sees A and A# at the same strength (0.50), so the evidence for the minor third is weak early in the song. In the app the user analyses a selection of at most 60 s,
so the same weakness can show up there. A real fix needs stronger evidence for the third in the first place; it is still open.

### So What (Miles Davis): a case the key stage handles and the chord stage does not

Truth supplied by the user: D Dorian, static Dm7, a free (rubato) intro of about 30 s. Key from the whole recording: D minor for both engines. The first 40 s alone, which is the free intro, give Bb major at 5 % (Essentia) and D minor at 15 % (own):
the low confidence is the right answer there. Tempo: 75.3 BPM at 56 % over the whole recording, which says little because the intro has no beat. Chords: recall 100 % but precision 20-25 %: the estimator invents Am, Ab, Bb, Eb minor, G, Em over a static Dm7, because the
walking bass and the extensions (9ths, 11ths) are read as chord changes. Open item for the chord stage: a stronger prior for staying on a chord, and less trust in the bass line as a chord root.

### The first parallel-mode failure of both engines: a funk jazz vamp in F minor

Blind test 3 (the user supplied the structure afterwards; three AI answers agree: F minor, Fm7 / Db7 / Dm7 / Fm7, about 116 BPM). Over the whole recording **both engines say F major** (Essentia r 0.71 against 0.60 for F minor; own 0.73 against 0.65), so
key exact is 9/10 for each. Likely cause (a hypothesis, not verified): the Dm7 bars carry a natural A, the major third of F, while the real F minor evidence (Eb and Ab at 7-10 %) is spread thinly. This is a *parallel* confusion (same tonic,
other mode), different from the relative-key confusion that the conformal sets were built for. The Essentia conformal set {F major, C minor, Bb major, F minor} covers it (gap 0.11, set size 4); on the first 60 s alone the own set {F minor, F major} also covers,
but over the whole recording the own engine tips to F major, so it is unstable here. Chords: recall 100 % (Fm, Db, Dm found), precision 60-75 % (an extra F, and Bbm for the own engine). Tempo 112.1 BPM (83 %) against about 116 from the sources: 3 % low.
The BPM column stays empty because 116 is approximate. Open: a score for evidence of the minor third in modal music with borrowed chords.

## Finding: a recording tuned half a semitone off (Bob Marley, Could You Be Loved)

The own engine read this file as nearly flat chroma (every note 6-10 %), chord recall 60 %, while Essentia was fine. Cause: the file sits about 45 cents from A = 440. The tuning estimate is a circular mean of the peak positions (`estimateTuningCents`); the peaks straddle the +-50 cent wrap, so the resultant length was R = 0.19, just under a fixed floor of 0.2, and the function answered "in tune" (0). The note grid then fell between the notes.

Fix: the floor was replaced by a significance test. With no tuning, `n * R^2` is Exp(1) for `n` independent peaks, so 0.19 from ~10^4 peaks (null R about 0.02) is overwhelming, while the same R from a handful of peaks is not. The test uses `n_eff = (sum m)^2 / sum m^2 / 10` (peaks of one frame are harmonics of the same notes) and needs `n_eff R^2 >= 12`. Result: tuning 45.0 cents, chroma matches Essentia, own chord recall on this song 60 -> 80 %, over the 11 songs with chords 80 -> 83 %; keys unchanged (12/13 for both engines). A regression test covers peaks scattered across the wrap.

## Round: acoustics and jazz / classical theory (synthetic corpora, then real songs)

**New synthetic corpus** (`scripts/eval/synth-jazz.ts`, `synth-advanced.ts`): 11 progressions in the idioms the first corpus lacked: ii-V-I, minor ii-V-i, turnaround, tritone substitution, blues with a dominant-seventh tonic, minor blues, dorian and mixolydian vamps, harmonic minor with the leading tone, a secondary dominant (V/V) and a circle of fifths; rootless jazz voicings with walking bass, stiff-string piano timbre. Key and chords are known by construction. First run (44 clips, key exact): own 82 %, Essentia 82 %; chord recall own 89 %, Essentia 72 %.

**What failed, and why** (both engines): "C D7 G C" is read as G major (its notes C D E F# G A B are exactly G major) and "Dm7 G7 Cmaj7" with rootless voicings as G major (the tonic C is hardly sounded). A pitch-class histogram carries no order, so no profile can separate these; this is the identifiability limit of `docs/key-confidence-theory.md` met again in a musical setting.

**Harmonic function** (`src/analysis/function.ts`): the tonic is where the harmony comes to rest. A hand-written grammar (theory, not learned) rewards a dominant falling a fifth onto the candidate tonic (V -> I, weight 1), IV -> I, ii/IV -> V, V -> vi, in-key chords and time on the tonic. The key whose r + 0.1 * function score is highest leads. Measured with `scripts/eval/function-lab.ts` (lambda swept 0 to 0.5): at 0.1 no data set got worse for either engine; Essentia jazz/classical 82 -> 89 %, real songs 11 -> 12 of 13; own jazz/classical 84 -> 86 %, real songs 12 -> 12 of 13, basic corpus unchanged. From lambda 0.2 the own engine lost a real song, so 0.1 it is. When the chords overrule the notes the answer is reported as a close call: confidence is capped at 0.5, the verdict is "ambiguous", and the result says what the notes alone preferred. The calibration and conformal tables were fitted on chroma-only rankings and are left as they are.
Limits: the grammar sees triads (the chord stage has no sevenths yet), the corpus and the grammar were written by the same person, and the real set has 13 songs; treat the gain on the jazz/classical corpus as a design check, not a validation.

**Stiff strings** (`inharmonicity` option, `scripts/eval/inharmonic.ts`): partial h of a stiff string sits at h f0 sqrt(1 + B h^2) (Fletcher 1964). Modelling it raises the share of chroma energy on the notes played from 87.6 % to 92.7 % (B = 5e-4, realistic piano stiffness) and costs nothing on ideal strings. On the 13 real songs it did **not** help (B = 4e-4 lost a key, 2e-4 and 7e-4 lowered chord recall), probably because real recordings mix stiff and non-stiff sources. The option stays, default 0 (off).

## The three open risks of the maths audit: solutions, measured

The audit (`docs/math-audit.md`) ranked three risks. Each now has an implementation or a method, measured on the 13 real songs and the 132-clip jazz/classical corpus. Two of the engine options are **built and kept off**: on today's data they do not beat the current defaults, and a 13-song set cannot tell a 1-song difference from noise.

### 1. The low register (bins too wide below ~130 Hz)

*Physics.* Frequency resolution of an N-point frame is sr/N: 5.4 Hz at 8192 points. A semitone at E1 is 2.45 Hz, at A2 6.5 Hz, so below about 130 Hz neighbouring notes share bins (the Rayleigh criterion for Blackman-Harris is about 2 bins). Time-frequency uncertainty forbids fixing both at once, but bass notes last: the low band can afford a long window.

*Solution* (`bassFftSize`, `bassSplitHz`): a second frame of 16384 or 32768 points centred on the same instant; below the split its peaks replace the short frame's (magnitudes rescaled by N/L so a sine has the same height in both). Unit test: E1 + F1 together, the short frame puts 62 % of the bass chroma on wrong notes, the 32768 frame 32 % and splits E/F evenly (`tests/unit/engine-chroma.test.ts`).

*Measured.* Real songs: 32768 points hurt (key 12 -> 11/13, chord recall 83 -> 78 %: it smears walking bass and chord changes); 16384 points with split 130 Hz is neutral (12/13, recall 82 %, precision 81 %). Kept off. Theory for later: a constant-Q front-end (window length proportional to the period, as the ear does) or reassignment (instantaneous frequency from the phase derivative) gives the low notes resolution without the long window's smear.

### 2. Grid selectivity and the leak of high partials

*Physics.* +-40 cents is a fixed tolerance in log frequency. Peak errors are not: with log-parabolic interpolation they are under 2 cents where partials are well separated and up to about 12 cents where two partials share a bin, i.e. they scale with bin width / frequency. A fixed 40 cents accepts 80 % of every semitone at 2 kHz and lets the 7th, 11th and 13th partials pass for notes.

*Solution* (`minToleranceCents`, `toleranceBins`): the tolerance at frequency f is max(minimum, cents spanned by k bins at f), capped at 40. With a 15-cent floor and one bin, it is about 40 cents near 130 Hz and 15 cents above 350 Hz. Plus `cancelHarmonics: 16` from the audit (remove partials 9-16 of a chosen note).

*Measured.* Adaptive tolerance alone: real songs key 12/13, recall 83 %, precision 80 -> 78 %; synthetic jazz/classical key 92 % (same), recall 89 -> 85 %, but **no confidently wrong key** (0 of 75 clear calls wrong, was 1 of 78) and every wrong key flagged. With deeper cancellation too, real key 11/13 (Sauna to its relative C minor). Kept off: the parameters it interacts with (`stopRatio`, `singlePartialFactor`) were tuned with the old tolerance and need re-tuning on a larger real set.

### 3. Calibration fitted on synthetic music

*Statistics.* A prediction set promises 90 % coverage on data exchangeable with the calibration set. Synthetic clips are not exchangeable with recordings (covariate shift), and 13 songs measure little: 13/13 covered only says the true coverage is at least 75 % (exact Clopper-Pearson 95 % interval, `scripts/eval/stats.ts`, unit-tested), and about 139 songs are needed to pin 90 % to +-5 points.

*Solution, implemented* (`pnpm tsx scripts/eval/conformal.ts --root <audio> --real-only`): exact intervals on real coverage, and **real-only conformal** by leave-one-out (fit q on 12 songs, test on the 13th). Result: the q that real music asks for is *smaller* than the synthetic one (Essentia 0.110 vs 0.189; own engine 0 vs 0.050: its top key was right on all 13 first minutes). So the synthetic calibration errs on the safe side (sets a bit larger than needed); we keep it, because 13 songs are too few to shrink sets on.

*Solutions, theoretical, for when there are more songs:* (a) **weighted conformal prediction** under covariate shift (Tibshirani et al. 2019): weight each synthetic calibration clip by the likelihood ratio real/synthetic of its features (estimated with a small classifier on chroma statistics, margin, length), which keeps the guarantee for real music while using the large synthetic corpus; (b) **Mondrian conformal**: a separate q per stratum (selection length, idiom, tonal clarity), which is what the selection-viability overlay needs; (c) **adaptive conformal inference** (Gibbs and Candes 2021) updating q online from confirmed songs as users and testers supply truth; (d) the data plan in the README of `scripts/eval/` (keys stated in titles, lead sheets, modal and modulating music, detuned and phone-microphone recordings) to reach the ~140 songs.

## Items 5-10 of the research TOP 10 (measured)

| Item | What was built | Result | Shipped? |
|---|---|---|---|
| 5. Whitening, treble/bass chroma | `whiten`, `trebleOnly` options in `engine/chroma.ts` | Real songs: whitening 0.5 key 12/13 but chord recall 85 -> 80 %; treble-only key 4/13 (the bass fundamental is the best tonic cue; our harmonic explanation with compression already balances timbre) | Off |
| 6. Key over time | `keyPath` in `engine/key.ts`: Viterbi over 24 keys on 5 s windows, sticky (0.99), relative moves joined, sections under 20 s merged | Synthetic modulations 12/12, boundary within 0.1 s; real songs 11/13 single section (So What's free intro, the funk vamp's last 20 s) | Yes: `key.sections` and a warning when the key moves |
| 7. Sevenths | `addSevenths`, `parseChord` in `engine/chords.ts` (on top of the triad path) | Jazz corpus frame accuracy with sevenths 24.9 -> 44-49 %; real songs cannot separate a chord's seventh from melody notes (62 % found vs 25 % false) | Off (`sevenths` option) |
| 8. Calibration | score temperature 0.1 -> 0.05; Mondrian conformal per mode of the top key (`CONFORMAL_Q_BY_MODE`) | NLL of the true key 0.52 -> 0.38 (fresh synthetic) and 0.47 -> 0.22 (real); coverage with a major top 86 % -> 95 %, minor top 100 % with single-key sets | Yes |
| 9. SPL core (Pressure) | `engine/spl/`: A/C/Z weighting at any rate, F/S, Leq, LCpeak, 1/1 and 1/3-octave bands, band-cut advice | A/C within 0.04 dB up to 1 kHz, 0.85 dB worst at 8 kHz; exact Leq/F/S tests; cut planner inverse to 1e-9 | Library (no UI yet) |
| 10. Measurement core (alignment) | `engine/measure/`: Welch spectra, H1/H2, coherence, GCC-PHAT and phase-slope delay, log sweep and deconvolution, fractional-octave smoothing, minimum/excess phase, EQ-able split | H1 0.02 dB / 0.2 deg; coherence matches SNR/(1+SNR); sub-band delay: GCC-PHAT 3-5 us for a pure delay but 3 ms off with a 90 deg offset, phase slope 13 us and reports the offset | Library (no UI yet) |

## Key over time on scored classical music (Moonlight I, Clair de lune), 1.1.0

Truth: expert chords and keys aligned to the user's recordings (scripts/eval/truth/, scripts/eval/score-align*.ts); measured with
scripts/eval/key-sections.ts. Research behind it: docs/research-pedal-and-minor.md.

| Key path, share of the annotated time | Moonlight I | Clair de lune | Both |
|---|---|---|---|
| 1.0.0 | 37 % | 75 % | 55 % |
| + standing on the dominant (pedal section merged into the key it prepares) and monotonality (short related region between two sections of one key) | 60 % | 100 % | 79 % |

- Pedal rule: a section whose strongest bass note is the same in at least half its windows, and is the dominant of the next
  section's key, takes that key (Moonlight bars 28-41, G-sharp pedal; Clair de lune bars 43-50, A-flat7). `pedalShare` (1 = off).
- Monotonality: a section in a key whose tonic chord belongs to the surrounding key (V, IV, ii, iii, vi; III, iv, v/V, VI, VII in
  minor), at most 90 s, with that key on both sides, is a region of it. `regionSeconds` (0 = off).
- No regressions: real songs with one key section 15/18 (the two classical pieces and Whitney, which really modulates, are the
  others), Whitney's +2 modulation still found, synthetic modulations 12/12.
- Leading tone, gated (ON, `leadingTone` 0.16): a minor key gains up to 0.16 correlation for its raised seventh standing above the
  notes foreign to both relatives (in units of the mean pitch-class level), but only when the bass leans to the minor tonic at least
  as much as to the relative major's tonic. Ungated it turned Vulfpeck's Sauna (E-flat major, B natural from V7/vi) into C minor;
  with the bass gate the whole-region key stays 17/18 at every weight tried (0.08-0.32). Effect at 0.16: key path 79 -> 82 %,
  Moonlight per-minute keys 2/6 -> 4/6 (minutes 3-6 C-sharp minor), synthetic corpus 86.5 -> 87.5 %.
- The real-set harness now also prints the shipped engine's key for the whole region in one go ("whole-region engine key"): 17/18,
  both classical pieces right; the older per-window "key exact" column reads the summed chroma without bass (15/18).
- Tried and kept OFF: a circle-of-fifths prior on key moves (`fifthsDecay`, after Noland and Sandler 2006). Normalised, it makes
  near excursions cheaper (key path 82 -> 65 %); penalising only distant moves (d > 1) turns Moonlight's pedal section into
  G-sharp minor, which then escapes the pedal rule (82 -> 63-69 %). The pedal and monotonality rules already do this job.

## Viability of a selection (shown on the waveform), 1.1.0

Before analysing, each selection and saved slot shows its viability: the chance its key comes out right
(`src/mcore/bridges/tonic/viability.ts`). The chroma of the whole file is computed once in a worker after loading; every selection is
answered from its frames with the same key model as `analyse()`. The key confidence ignores length, which matters most, so
it is recalibrated: `viability = sigmoid(a + b * logit(confidence) + c * log2(seconds / 20))`, fitted by logistic regression
on 1966 selections (3-60 s) of the 18 real songs (Moonlight against its aligned score), `scripts/eval/fit-viability.ts`.
Held out one song at a time it is calibrated: Brier 0.253 (raw confidence) -> 0.213; by length predicted / right 42/42 % at
3 s, 49/47 % at 5 s, 71/71 % at 20 s, 83/79 % at 60 s; by predicted band 25/30, 40/42, 61/59, 78/74, 88/90 %. Overlapping
selections are not independent: 18 songs is the real sample size. Refit as songs are added.

## No bass line, no bass evidence (1.3.0)

A 5.3 s a cappella vocal loop labelled C minor by its sample pack (sung C D E♭ F G B♭, the first phrase ending on a long C4)
came out G minor. Cause: the bass limit is 250 Hz, so the singer's lowest note (B♭3, 233 Hz, at the end of the loop) was read as
the bass, and the bass weight pulled the key to B♭ / G minor. Without it the notes alone say C minor (0.533 vs C major 0.530);
the chord order then flipped it to C major, because on a held sung C the voice's 5th harmonic reads as an E (a "C major chord").

Rule: bass chroma, bass windows and chord-order steps are key evidence only when a bass note sounds in at least half of the
energy-weighted frames (`bassCoverage` ≥ `MIN_BASS_COVERAGE` = 0.5). Measured coverage: every song of the real set 92-100 %,
the vocal loop 29 %. Two polyphony measures (top-note share, notes per frame) did not separate the vocal from the songs
(0.51 / 3.3 vs 0.29-0.50 / 3.0-5.6), so they are not used.

Real set (19 files): the 18 songs give exactly the same results; whole-region key 17/19 -> 18/19 (the vocal: C minor, shown
as ambiguous with C major at 35 %, which is fair for one short E♭). Tempo on the loop is still wrong (71.1 vs 90): 8 beats are
too few for the comb.

## Tempo of a loop from its length and its grid (1.4.0)

The a cappella loop (2 bars at 90 BPM, 5.333 s) read 71.1 BPM: the voice enters on off-beats and sixteenths with rests, so the
autocorrelation comb has few onsets and none on the beat. A loop cut to whole bars starts on a downbeat, so its tempo is one of
60 n / duration (n = 4, 8, 16 ... beats), and the right one puts the attacks on its grid counted from the first sample.

`loopTempo` scores each candidate as the energy-weighted mean of cos(2 pi t / P) over the attacks, for the beat, eighth and
sixteenth grids (none finer than 120 ms). The attacks come from `attackEnvelope` (E^0.3 rise in 10 ms frames): the tempo's
spectral-flux envelope peaks 20-35 ms before the attack (long frames, log compression), which is harmless for periods but ruins
phase against time zero. Used by the Tonic bridge only when the whole file is analysed.

| | grid score of the best candidate |
|---|---|
| 460 random 4-16 s cuts of the 18 real songs | median 0.03, p99 0.15, max 0.19 |
| the vocal loop | 0.29 at 90.00 BPM (71.1 scores at chance level) |

Threshold `LOOP_GRID_MIN` = 0.25: no random cut passes it. It rests on one real loop; more loops should set it. The loop now reads
90 BPM and is classified as a loop (it was a one-shot).
