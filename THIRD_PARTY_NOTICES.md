# Third-party notices

Tonic is proprietary (see `LICENSE`). Its analysis is MCore, our own code. It bundles the components below. Versions are the ones locked in `pnpm-lock.yaml`.

## Shipped to the browser

| Component | Version | Licence | Notes |
|---|---|---|---|
| [Preact](https://preactjs.com) | 11.2.0 | MIT | UI rendering. |
| Moshly design tokens (`src/styles/tokens.css`, `moshly.css`, `moshly-kit.css`) | copy | same organisation | Colour tokens copied from `emptytown/moshly-design-tokens`. Do not edit by hand. |
| [Inter](https://github.com/rsms/inter) and [Inter Tight](https://github.com/rsms/inter-tight) (Fontsource) | see `package.json` | SIL OFL 1.1 | The latin subset, one variable file each. |

No analytics or CDN libraries are loaded at runtime. The fonts are served from Tonic's own address.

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
