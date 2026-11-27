# Third-party notices

Tonic is licensed under the **GNU Affero General Public License v3.0 only** (see `LICENSE`).
It bundles the components below. Versions are the ones locked in `pnpm-lock.yaml`.

## Shipped to the browser

| Component | Version | Licence | Notes |
|---|---|---|---|
| [essentia.js](https://github.com/MTG/essentia.js) (JavaScript API and WebAssembly build of [Essentia](https://essentia.upf.edu)) | 0.1.3 | **AGPL-3.0** | © Music Technology Group, Universitat Pompeu Fabra. This is why Tonic is AGPL-3.0: the engine is bundled with the app. Source for the engine: the links above. |
| [Preact](https://preactjs.com) | 11.2.0 | MIT | UI rendering. |
| Moshly design tokens (`src/styles/tokens.css`) | copy | same organisation | Colour tokens copied from `emptytown/moshly-design-tokens`. Do not edit by hand. |

AGPL-3.0 section 13 asks that users who interact with the program over a network can get its source. Tonic runs entirely
in the browser, and the page footer links to the source repository: <https://github.com/emptytown/moshly-tonic>.

No fonts, analytics or CDN libraries are loaded at runtime. The interface asks for `Inter` and falls back to the system font stack.

## Build and test tooling (not shipped)

| Component | Version | Licence |
|---|---|---|
| Vite | 8.4.0 | MIT |
| @preact/preset-vite | 2.10.6 | MIT |
| TypeScript | 7.0.2 | Apache-2.0 |
| Vitest | 5.1.2 | MIT |
| tsx | 4.23.15 | MIT |
| @types/node | 26.6.11 | MIT |

Transitive dependencies of the tools above are covered by their own licences; run `pnpm licenses list` for the full list.
