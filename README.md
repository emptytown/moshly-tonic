# Tonic

Drop an audio file, get its **key, scale, BPM and loudness**. Everything runs in your browser: **no audio is ever uploaded**.
A free app in the [Moshly](https://moshly.io) set. Proprietary (see [Licence](#licence)). Its analysis is **MCore** (the `@emptytown/mcore` package, source in emptytown/moshly-modules), our own code with no third-party analysis library.

**Names:** *Tonic* is the app; *MCore* is the analysis engine inside it, kept separate so other Moshly apps (Pressure, the sound-system alignment app) can use it under its own name.

- **Waveform with region selection:** drag to select up to 60 s, save up to **3 selections** per file, analyse one or all.
- **Pinch / Ctrl + scroll zoom**, Shift + scroll or two-finger pan, and an overview strip for the whole file.
- **Double-tap a selection to play it** (draft or saved); double-tap empty waveform, or press Escape, to clear the draft.
- **Cancel** a running analysis at any time: the worker is stopped and replaced; replacing the file does the same.
- **Honest results:** every field carries a confidence or a margin; close calls are labelled **Ambiguous**.
- **Sample ID card:** type (song, loop, one-shot), key candidates, compatible scales, scale by goal (dark, pop, modern, tense),
  BPM, integrated LUFS, peak, RMS, spectral centroid, estimated chords, notes outside the scale, Camelot neighbours and transpositions.
- **Export** the full result as JSON (generated in the browser, never served as a static file).

See `docs/hub-integration.md` for how Tonic plugs into the Moshly hub (Browshly frame, plan hand-over, what the hub still needs).

## Looks and plans

Same interface, two amounts of information. The look is a toggle on the waveform card.

| | **Simplified** (free plan) | **Complicated** (bonus on every paid plan, same free slot) |
|---|---|---|
| Saved selections per file | 2 | 4 |
| Waveform | luminous envelope, one colour | + colour that follows the brightness of the sound, spectrogram behind it, time grid, frequency scale (100 Hz, 1 kHz, 10 kHz), duration on every selection |
| Explorer | a teaser | choose a mood: scale, the notes to lean on (tonic, stable, colour), chords of the scale, progressions you can hear, tempo range for the mood compared with your BPM, loop lengths, delay times, Camelot and related keys |

**Recording** works the same in both looks: a "Record" button (microphone, voice-memo style: red dot, clock, live level strip, Stop / Cancel, up to 5 min) turns what you play into a file the app opens in the waveform like a dropped one. Nothing is uploaded: a take is kept in this browser (IndexedDB) as soon as it stops, with the audio of the 5 newest scans, and leaves it only when you tap **Share recording** (under **Recover a scan**, on the opening screen and with a file open, in both looks), which opens the system share sheet (or downloads the file where there is none). Echo cancelling, noise suppression and auto gain are switched off, since they would change the music being measured. The browser asks for the microphone once; `Permissions-Policy` allows `microphone=(self)` only. When the app runs inside the Browshly frame on moshly.io, the frame needs `allow="microphone"`.

Results of the analysis are the same in both looks. Plans use the Moshly names (free, solo, collective, business, major; god and semi_god count as major).
**Where the plan comes from:** Tonic signs in the way the other Moshly apps do (Days): Browshly opens `tonic.moshly.io/auth/callback?token=<one-time>`, the browser trades it at `moshly.io/api/auth/sso/verify` and keeps the user (`tonic.user` in localStorage). Free = Simplified; every paid plan (solo, collective, business, major) = Complicated. Opened on its own with no sign-in, it runs as free and the paid popup offers "Open Tonic in Moshly". On localhost and `*.pages.dev` previews `?plan=<name>` sets the plan for testing.
**The gate is client-side**: the app is static, so anyone who edits the page can switch the look on. It is a product nudge, not security.

The Explorer's moods are **stylistic conventions from common practice** (which scale, which chords, which tempo range people usually associate with a mood), written by hand in
`src/music/explorer.ts`. They are not learned from data and not validated against listeners. Chord names and Roman numerals are computed from semitone offsets, never typed, and are unit-tested.
When the key is ambiguous (A minor / C major), the Explorer lets you choose the home key from the conformal set.

## Language

English, or Portuguese for whoever chose it in Moshly (cookie `moshly_lang`, package `@emptytown/moshly-lang` in `vendor/`). Tonic has no picker of its own.

- Write a text in English where it is used, as `t('Slot {n}', { n })`, and its Portuguese in `src/lib/pt.ts` under the same English. `pnpm check:lang` fails when one is missing.
- MCore answers in English and its results are saved and exported that way. `engineText()` (`src/lib/engineText.ts`) translates them as they are shown; after an MCore update, add its new texts there. The names of slots and results are also stored in English (`labelText()` in `src/state/slots.ts`).
- In Portuguese a saved slot is a "seleção". Notes keep their letters (C, F♯), like the chords and Camelot, and the producers' words stay in English (delay, groove, half-time, release).

## Load and privacy rules

| Rule | How it is met |
|---|---|
| Analysis only in the browser, in a Web Worker | `src/worker/analysis.worker.ts`; decoding (Web Audio) happens on the main thread, analysis in the worker. |
| No network during analysis | The engine (one small worker script, no WASM) is fetched once, on the first dropped file. After that, zero requests. Checked by `tests/integration/analysis.test.ts` (fetch, XHR and WebSocket stubs that throw) and by `scripts/e2e.mjs`, which records every request in a real Chromium. |
| No backend | Static files only: no Workers, no Fly machines, no API. |
| Supabase | **Not implemented in this version.** If added, it must stay off by default, store only the result JSON (never audio), require login and consent, and cap saves per user per day. |
| Static assets, aggressive cache | `public/_headers`: `/assets/*` is `immutable` for a year; hashed names. HTML is `must-revalidate`. |
| Result JSON never a static file | Exports are Blobs created in the page. `_headers` also marks any `*.json` as `no-store`. |
| Engine is lazy | The worker is only created when the first file is analysed; the browser caches it (immutable header). |
| No third-party analytics, fonts or CDN | Strict CSP in `_headers` (`default-src 'self'`, `connect-src 'self'`), the same for the worker: no `eval`, no WASM anywhere. |
| Saved selections | Stored in `localStorage` as time ranges keyed by a fingerprint of file name, size and length. Never audio. |

## Free-plan limits

| Limit | Value |
|---|---|
| Analysis length | **60 s** per analysis. Longer regions are cut, with a visible warning; the selection UI clamps to 60 s. |
| File size | **25 MB** |
| Formats | WAV, MP3, FLAC, OGG |
| Decoded length | 10 min (the whole file is decoded to 44.1 kHz PCM to draw the waveform, about 21 MB per minute for stereo) |
| Saved selections | 3 per file |

## Stack

- **Vite 8 + TypeScript 7 + Preact 11.** Vanilla-sized UI, no router, no state library.
- **MCore** (`@emptytown/mcore`; Tonic uses its `music` and `tuner` bridges, see MCore's README in moshly-modules): FFT, windows, spectral peaks, chroma by harmonic explanation, tuning, key with harmonic function and conformal sets, chords, tempo, BS.1770 loudness. Plain TypeScript, no dependencies, built from published papers and standards (`modules/MCore/docs/research/provenance.md` in moshly-modules).
- **Vitest 5** for tests. **Playwright + Chromium** for `scripts/e2e.mjs` (not a runtime dependency).

### Dependencies: MCore only

Tonic's only analysis dependency is MCore. Everything about the engine lives in MCore (emptytown/moshly-modules, `modules/MCore`):
its tests, the research and calibration harness (`research/`), the synthetic corpora, the reference oracle and the research notes (`docs/research/`).
Tonic keeps only app code and app tests. `scripts/size.mjs` fails if any WASM appears, and the e2e asserts that no WASM is fetched and that the worker runs without `eval`.

## Build, test, run

Node 22 and pnpm 10. MCore is installed from the package file in `vendor/` (see "MCore version"), so no token is needed:

```bash
pnpm install
pnpm test          # app unit + integration tests (synthetic audio, no network)
pnpm build         # type-check + production build into dist/, no warnings
pnpm check:lang    # every text has its Portuguese
pnpm size          # bundle budget report
pnpm preview       # serve dist/ locally on :4173
```

The analysis worker needs the production build: use `pnpm build && pnpm preview` to try the whole app. (`pnpm dev` serves the UI, but Vite's dev server does not support the classic worker with imports.)

End-to-end check in a real browser (needs Playwright and fixtures, see the header of `scripts/e2e.mjs`):

```bash
node scripts/e2e.mjs path/to/fixtures path/to/screenshots
```

### Accuracy evaluation

Accuracy is measured in MCore, not here: `modules/MCore/research/` (key, chords, tempo, calibration on your own labelled files and on
synthetic corpora) and `modules/MCore/eval/` (the eval loop the apps feed). From `modules/MCore`:

```bash
npm run research:eval -- labels.csv --root /path/to/audio
npm run research:synth           # synthetic corpus, with a calibration table; --seed N for a corpus the model never saw
npm run research:calibrate       # refit the confidence model and rewrite core/calibration.ts, then release MCore
```

**There is no accuracy figure for real music yet.** Synthetic results only prove the plumbing and compare algorithm versions.

## Measured numbers

Measured on **this CI-style container** (4 vCPU Intel Xeon 2.1 GHz, 16 GB RAM, Chrome for Testing 158 headless, no throttling), not on a typical laptop. Treat them as a reference point and re-measure on your own machine.

| Measure | Result |
|---|---|
| Initial bundle, gzip (HTML + JS + CSS, no worker) | **32.2 KB** (budget 150 KB) |
| Analysis worker = the whole MCore, gzip (lazy) | **10.0 KB** (was 48 KB worker + 527 KB WASM with the third-party engine) |
| Analysing a 60 s region, in the worker | about **1.8 s** (was about 3.2 s) |
| Click on "Analyse" to results on screen, 60 s, warm cache | about 2.0 s |
| Extra browser memory during a 60 s analysis | about **+33 MB** (was +106 MB) (resident memory of the whole Chromium process tree, sampled every 50 ms; baseline about 750 MB) |
| Lighthouse 12.8.2, mobile preset, home page | Performance **100**, Accessibility 95 (one contrast finding fixed afterwards), Best Practices 100, SEO 100. FCP 1.1 s, LCP 1.2 s, TBT 30 ms, CLS 0 |
| Network requests after the first engine load | **0** (asserted in `scripts/e2e.mjs`) |

## Heuristics you should know about

- **Key:** per-frame spectral peaks give the recording's **tuning** (in cents, from how far peaks sit from the nearest semitone), then each peak is explained by the fundamental that produces it (harmonic explanation with iterative cancellation), giving chroma on a tuning-corrected grid and a separate **bass chroma** (< 250 Hz, where chord roots live) added at weight 0.25.
  The 24 keys are ranked by the mean Pearson correlation with the **Temperley (2005) and Krumhansl-Kessler (1982)** profiles; using both is as accurate as the best one alone and depends less on a single model.
  `score` is a softmax share (sums to 1), `correlation` is Pearson r, `margin` is r(1st) minus r(2nd). See [Key confidence](#key-confidence).
- **Tempo:** MCore `core/tempo.ts`: onset strength in 24 log bands, autocorrelation scored on a comb of the period's multiples (sub-frame precision), log-normal prior at 120 BPM for the octave (Ellis 2007). On the real set 6/6 confirmed BPMs within 2 %, 24/24 synthetic songs; like the reference it reads a 174 BPM click as 87 (half/double are always listed). The tempo is dropped ("No beat detected") when the signal is steady and has almost no onsets. Half and double time are always listed as alternatives.
- **Material type:** simple deterministic rules on length, onset rate, decay and how well the length fits whole bars. Confidence is the winner's softmax share (scores halved so it does not read as certainty). It is a guess, not a classifier trained on data.
- **Scale by goal:** conventions, not guarantees. The UI and the JSON both say so.
- **Chords:** triads only (major and minor) from 1 s windows of chroma. Rough by design.
- **Sample rate and channels** are read from the file header when possible (WAV, FLAC, Ogg, MP3). Audio is decoded and resampled to **44.1 kHz** by the app; the engine itself accepts any rate from 8 kHz.

## Key confidence

The app reports two separate, calibrated numbers, because they answer different questions:

| Claim | Example | Why it is separate |
|---|---|---|
| **Exact key** | "A minor, 78 % sure" | A minor and C major use the same seven notes, so only the weight of the "home" chord can tell them apart. Am-F-C-G is also vi-IV-I-V in C major: the audio is the same, only the convention differs. |
| **Same notes** (key or its relative) | "C major / A minor, 96 % sure" | For writing or sampling, the note set is usually what matters, and it is much more certain. |

Confidence is the estimated probability of being right, from a logistic model on three observable features: the **margin** to the runner-up, the **strength** of the match and the **agreement** between ~5 s windows
(MCore `core/calibration.ts`, fitted by `npm run research:calibrate` in MCore). It is forced to be monotonic (more margin, strength or agreement never lowers it), anchored at "no information", and **capped by the margin**
(a near tie is at most about 50 %, even if every window agrees: a constant tone agrees with itself everywhere).
"Ambiguous" means the estimated chance of the exact key is under 60 %.

Measured on the **synthetic corpus** (MCore `npm run research:synth`: 24 keys, chord progressions with bass, melody, drums, three timbres, random tempo and detune; 96 clips of 20 s), old algorithm versus new:

| | Before (Temperley only, no tuning, no bass, margin-based confidence) | After | After, **held-out corpus** (new seeds, nothing refitted) |
|---|---|---|---|
| Exact key | 70.8 % | **80.2 %** | **78.1 %** |
| Truth in top 3 | 86.5 % | **99.0 %** | **97.9 %** |
| MIREX weighted | 80.0 % | **86.1 %** | **84.6 %** |
| Key or its relative | not measured | 100 % | 97.9 % |
| Clips shown at 80-100 % confidence | only 68 % right (59 clips) | **94 % right** (53 clips) | **94 % right** (51 clips) |
| Mean confidence on progressions with the same chords as the relative key | 95 % (wrong) | 75 % | 72 % |

Before, the confidence did not mean anything (the most "confident" bucket was wrong a third of the time, and it was most confident exactly where the music is ambiguous). After, "94 %" is right about 94 % of the time on this corpus.
Cross-validated Brier score of the exact-key model: 0.150 against 0.171 for always predicting the base rate.

**Read this before quoting numbers.** The corpus is synthetic and much easier than real recordings, and the confidence model was fitted on it. On real music expect lower accuracy and less reliable absolute confidence; the
ordering (higher = more likely right) should hold. The honest next step is to run MCore's `npm run research:eval` on your own labelled files and recalibrate. Cases that remain hard by nature: modal or relative-key-identical progressions, modulations, atonal or
percussive material, and sections shorter than a few seconds.

Experiments are in MCore `research/eval/lab.ts` (compares chroma and profile variants on cached features in seconds; each choice above was picked there, not guessed).

## MCore version

`package.json` pins `@emptytown/mcore` to one package file, `vendor/emptytown-mcore-<version>.tgz`, built from
emptytown/moshly-modules (`modules/MCore`: `npm ci && npm test && npm run build && npm pack`). The file is committed so a build
needs neither the private repository nor a registry token. To take a new MCore: read its `CHANGELOG.md`, pack that version,
put the file in `vendor/` (remove the old one), point `package.json` at it, `pnpm install`, `pnpm test`. The app imports MCore only through bridges (`@emptytown/mcore/music`, `/tuner`), checked by
`tests/unit/mcore-bridges.test.ts`. Engine tests and research live in MCore.

## Deploy (Cloudflare Pages)

| Setting | Value |
|---|---|
| Build command | `pnpm build` |
| Build output directory | `dist` |
| Node version | 22 |
| Environment variables | `NODE_VERSION` only (MCore comes from `vendor/`) |
| Production branch | `main`, served at https://tonic.moshly.io |

The Pages project `moshly-tonic` is connected to this repository: a push to `main` deploys to production (https://tonic.moshly.io), any other branch gets a preview URL. Cloudflare runs the build itself, so nothing is uploaded from a laptop. (`wrangler pages deploy` also works, but do not let `wrangler` auto-configure the project: it rewrites it to a Worker, and Tonic must stay static.)

`public/_headers` is copied into `dist/` and applies the CSP and cache rules.

To run the end-to-end check against a deployed site: `E2E_URL=https://<your-pages-url>/ node scripts/e2e.mjs path/to/fixtures`.
If Tonic is opened inside the Moshly app frame, `frame-ancestors 'self' https://moshly.io` is already allowed.

## Name

"Tonic" was checked before publishing (27 Nov 2026):

- npm: `tonic` exists (an unrelated, abandoned static site generator); `tonic-app` is free.
- GitHub: many repositories contain "tonic"; the nearest in domain is `TonicAudio/Tonic`, a C++ audio synthesis library.
- **Not checked:** trademarks in the software class (Tonic.ai, a test-data company, may hold marks) and the app stores.
  Search EUIPO and USPTO before any public launch. If there is a conflict the name changes and the specification does not.

## Licence

Proprietary, all rights reserved (see `LICENSE`). Versions published before this change were released under AGPL-3.0 and remain available under it to whoever received them. Third-party components and their licences: `THIRD_PARTY_NOTICES.md`.
