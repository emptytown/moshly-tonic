# Tonic

Drop an audio file, get its **key, scale, BPM and loudness**. Everything runs in your browser: **no audio is ever uploaded**.
A free app in the [Moshly](https://moshly.io) set. Licensed AGPL-3.0 (see [Licence](#licence)).

- **Waveform with region selection:** drag to select up to 60 s, save up to **3 selections** per file, analyse one or all.
- **Pinch / Ctrl + scroll zoom**, Shift + scroll or two-finger pan, and an overview strip for the whole file.
- **Double-tap a selection to play it** (draft or saved); double-tap empty waveform, or press Escape, to clear the draft.
- **Honest results:** every field carries a confidence or a margin; close calls are labelled **Ambiguous**.
- **Sample ID card:** type (song, loop, one-shot), key candidates, compatible scales, scale by goal (dark, pop, modern, tense),
  BPM, integrated LUFS, peak, RMS, spectral centroid, estimated chords, notes outside the scale, Camelot neighbours and transpositions.
- **Export** the full result as JSON (generated in the browser, never served as a static file).

## Load and privacy rules

| Rule | How it is met |
|---|---|
| Analysis only in the browser, in a Web Worker | `src/worker/analysis.worker.ts`; decoding (Web Audio) happens on the main thread, analysis in the worker. |
| No network during analysis | The engine and its WASM are fetched once, on the first dropped file. After that, zero requests. Checked by `tests/integration/analysis.test.ts` (fetch, XHR and WebSocket stubs that throw) and by `scripts/e2e.mjs`, which records every request in a real Chromium. |
| No backend | Static files only: no Workers, no Fly machines, no API. |
| Supabase | **Not implemented in this version.** If added, it must stay off by default, store only the result JSON (never audio), require login and consent, and cap saves per user per day. |
| Static assets, aggressive cache | `public/_headers`: `/assets/*` is `immutable` for a year; hashed names include the WASM. HTML is `must-revalidate`. |
| Result JSON never a static file | Exports are Blobs created in the page. `_headers` also marks any `*.json` as `no-store`. |
| WASM is lazy | The worker is only created when the first file is analysed; the browser caches the `.wasm` (immutable header). |
| No third-party analytics, fonts or CDN | Strict CSP in `_headers` (`default-src 'self'`, `connect-src 'self'`). |
| Saved selections | Stored in `localStorage` as time ranges keyed by a fingerprint of file name, size and length. Never audio. |

## Free-plan limits

| Limit | Value |
|---|---|
| Analysis length | **60 s** per analysis. Longer regions are cut, with a visible warning; the selection UI clamps to 60 s. |
| File size | **25 MB** |
| Formats | WAV, MP3, FLAC, OGG |
| Decoded length | 10 min (the whole file is decoded to 44.1 kHz PCM to draw the waveform, about 21 MB per minute for stereo) |
| Saved selections | 3 per file |

## Shared engine

The audio core is the **Tonic engine**, which lives in [`emptytown/moshly-modules`](https://github.com/emptytown/moshly-modules)
under `modules/TonicEngine` (engine only, versioned on its own, shared with Hz and LINEOUT). Tonic vendors a copy into
`src/engine/tonic/` (never edit it there) with `pnpm sync-engine`; a bot (`.github/workflows/sync-tonic-engine.yml`) opens a PR
when the engine changes and Tonic's tests and build pass on it.

## Stack

- **Vite 8 + TypeScript 7 + Preact 11.** Vanilla-sized UI, no router, no state library.
- **[essentia.js 0.1.3](https://github.com/MTG/essentia.js)** (WebAssembly) for spectrum, HPCP chroma, tempo (`RhythmExtractor2013`) and loudness (`LoudnessEBUR128`).
  It is AGPL-3.0, which is why this repository is AGPL-3.0. The key, scale, chord and material logic is our own TypeScript on top (`src/analysis/`) so it can be unit-tested.
- **Why not Meyda:** Meyda (MIT) is smaller, but it has no key or tempo detection, so both would have to be written from scratch with lower accuracy. We kept it as the documented fallback only if the AGPL ever becomes a problem.
- **Vitest 5** for tests. **Playwright + Chromium** for `scripts/e2e.mjs` (not a runtime dependency).

### Notes on essentia.js 0.1.3

- It was last published in 2022 and is not actively maintained.
- Its "web" WASM glue is compiled for a window and reads `document.currentScript`. In a Worker that crashes, so `src/engine/tonic/document-shim.ts` installs a tiny stub first. The worker is built as a classic (IIFE) worker for the same reason.
- Vectors returned by the engine are freed with `.delete()` in the analysis loop, otherwise WASM memory grows with every frame.

## Build, test, run

Node 22 and pnpm 10.

```bash
pnpm install
pnpm test          # 40 unit + integration tests (synthetic audio, no network)
pnpm build         # type-check + production build into dist/, no warnings
pnpm size          # bundle budget report
pnpm preview       # serve dist/ locally on :4173
```

The analysis worker needs the production build: use `pnpm build && pnpm preview` to try the whole app. (`pnpm dev` serves the UI, but Vite's dev server does not support the classic worker with imports.)

End-to-end check in a real browser (needs Playwright and fixtures, see the header of `scripts/e2e.mjs`):

```bash
node scripts/e2e.mjs path/to/fixtures path/to/screenshots
```

### Accuracy evaluation

`scripts/eval/` scores key detection against **your own labelled files** (CSV `file,key`, no audio in this repo). See `scripts/eval/README.md`.

```bash
pnpm eval -- labels.csv --root /path/to/audio
```

**There is no accuracy figure for real music yet.** The tests only prove the plumbing on synthetic signals. Run the evaluation on a labelled set before quoting a number.

## Measured numbers

Measured on **this CI-style container** (4 vCPU Intel Xeon 2.1 GHz, 16 GB RAM, Chrome for Testing 158 headless, no throttling), not on a typical laptop. Treat them as a reference point and re-measure on your own machine.

| Measure | Result |
|---|---|
| Initial bundle, gzip (HTML + JS + CSS, no WASM, no worker) | **18.1 KB** (budget 150 KB) |
| Analysis worker, gzip (lazy) | 48.4 KB |
| WASM engine (lazy, cached), raw / gzip | 1.9 MB / **527 KB** (own budget: 700 KB gzip) |
| Analysing a 60 s region, in the worker | about **3.2 s** (3.1 to 3.6 s over repeated runs) |
| Click on "Analyse" to results on screen, 60 s, warm cache | about 3.4 s |
| Extra browser memory during a 60 s analysis | about **+106 MB** (resident memory of the whole Chromium process tree, sampled every 50 ms; baseline about 750 MB) |
| Lighthouse 12.8.2, mobile preset, home page | Performance **100**, Accessibility 95 (one contrast finding fixed afterwards), Best Practices 100, SEO 100. FCP 1.1 s, LCP 1.2 s, TBT 30 ms, CLS 0 |
| Network requests after the first WASM load | **0** (asserted in `scripts/e2e.mjs`) |

## Heuristics you should know about

- **Key:** average 12-bin chroma (HPCP) correlated with the Temperley (2005) major and minor profiles for all 24 keys.
  `score` is a softmax share (sums to 1), `correlation` is Pearson r, `margin` is r(1st) minus r(2nd).
  A margin under **0.08** is shown as **Ambiguous**. A pure single tone, for example, ties its major and minor and is reported as ambiguous on purpose.
- **Tempo:** Essentia `RhythmExtractor2013` (multifeature). Confidence is Essentia's value divided by 3.5, capped at 1. The tempo is dropped ("No beat detected") when the signal is steady and has almost no onsets. Half and double time are always listed as alternatives.
- **Material type:** simple deterministic rules on length, onset rate, decay and how well the length fits whole bars. Confidence is the winner's softmax share (scores halved so it does not read as certainty). It is a guess, not a classifier trained on data.
- **Scale by goal:** conventions, not guarantees. The UI and the JSON both say so.
- **Chords:** triads only (major and minor) from 1 s windows of chroma. Rough by design.
- **Sample rate and channels** are read from the file header when possible (WAV, FLAC, Ogg, MP3). Audio is decoded and analysed at a fixed **44.1 kHz** because Essentia's rhythm extractor expects it.

## Deploy (Cloudflare Pages)

| Setting | Value |
|---|---|
| Build command | `pnpm build` |
| Build output directory | `dist` |
| Node version | 22 |
| Environment variables | none; there are no secrets in the bundle |

The Pages project `moshly-tonic` is connected to this repository: a push to `main` deploys to production, any other branch gets a preview URL. Cloudflare runs the build itself, so nothing is uploaded from a laptop. (`wrangler pages deploy` also works, but do not let `wrangler` auto-configure the project: it rewrites it to a Worker, and Tonic must stay static.)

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

AGPL-3.0-only. See `LICENSE` and `THIRD_PARTY_NOTICES.md`.
