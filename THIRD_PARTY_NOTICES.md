# Third-party notices

Tonic is proprietary (see `LICENSE`). Its analysis is the Tonic Engine, our own code. It bundles the components below. Versions are the ones locked in `pnpm-lock.yaml`.

## Shipped to the browser

| Component | Version | Licence | Notes |
|---|---|---|---|
| [Preact](https://preactjs.com) | 11.2.0 | MIT | UI rendering. |
| Moshly design tokens (`src/styles/tokens.css`) | copy | same organisation | Colour tokens copied from `emptytown/moshly-design-tokens`. Do not edit by hand. |

No fonts, analytics or CDN libraries are loaded at runtime. The interface asks for `Inter` and falls back to the system font stack.

## Build and test tooling (not shipped)

| Component | Version | Licence |
|---|---|---|
| essentia.js (reference oracle in tests and eval scripts only; never in the build) | 0.1.3 | AGPL-3.0 |
| Vite | 8.4.0 | MIT |
| @preact/preset-vite | 2.10.6 | MIT |
| TypeScript | 7.0.2 | Apache-2.0 |
| Vitest | 5.1.2 | MIT |
| tsx | 4.23.15 | MIT |
| @types/node | 26.6.11 | MIT |

Transitive dependencies of the tools above are covered by their own licences; run `pnpm licenses list` for the full list.
