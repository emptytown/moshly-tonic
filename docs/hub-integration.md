# Tonic in the Moshly hub

Tonic is a **free, static app**, like Fifth Sense and Time: it has no backend. A Moshly login is needed to use it, like every Moshly app: without a signed-in user (`tonic.user`) the page goes to `https://moshly.io/app?app=tonic` (inside Browshly the frame signs in again). Localhost and `*.pages.dev` previews run without an account. This page lists what is done in this repo and what the hub (`Moshly-Site`) still needs.

## Done in Tonic

- `src/lib/moshlyShell.ts` is the vendored copy of `modules/MoshlyShell` (`emptytown/moshly-modules`; do not edit it, copy it again). The app creates `createMoshlyShell({ app: 'tonic' })`.
- `public/_headers` sends `Content-Security-Policy: frame-ancestors 'self' https://moshly.io`, so only moshly.io can frame the app (the e2e checks that moshly.io can and another site cannot).
- Inside the frame: the app asks the Browshly bar to take its colours (`moshly:theme`, read from the page background), hides its own logo (the bar shows the icon and name) and keeps the "nothing is uploaded" pill. Links to moshly.io use `shell.hubLinkTarget` so they leave the frame.
- **Sign-in and plan**: like Days. Browshly opens `/auth/callback?token=<one-time>`; `src/main.tsx` trades it at `https://moshly.io/api/auth/sso/verify` (`signInWithToken` in `src/state/plan.ts`, unit-tested), keeps `{ id, plan }` in localStorage (`tonic.user`) and starts the app at `/`. `_headers` allows `connect-src https://moshly.io` for that call. Free = Simplified; every paid plan = Complicated. Without a sign-in (opened on its own) the app runs as free, and the paid popup offers "Open Tonic in Moshly" (`moshly.io/app?app=tonic`). A product nudge, not security: Complicated is a visual option, nothing that costs money.
- The Record button needs the microphone: `Permissions-Policy: microphone=(self)` here, and `allow="microphone"` on the frame (below).

## Done in Moshly-Site (emptytown/moshly-site, branch `claude/project-thread-7tgs9y`)

- `moshly-apps.js`: `tonic` entry (`Free`, `https://tonic.moshly.io`, `shell: true`, `entry: '/auth/callback'` as Days, `permissions: ['microphone']`).
- `functions/api/_cors.js`: `https://tonic.moshly.io` may call `/api/auth/sso/verify` from the browser (as Days).
- `app.html`: the frame's `allow` adds the entry's `permissions` (allowlist: microphone) for the Record button.
- Icons (`assets/neo-brut-icons/tonic.png`, `assets/moshly-tonic-logo-svg.svg`), `/apps` entry, homepage app strip, launcher colour, news card.

## To do outside the code

- Cloudflare Pages custom domain `tonic.moshly.io` for the Pages project (DNS in the moshly.io zone).
- Trademark/name check for "Tonic" before the public launch (still open).
- Merge `general-tuning` to `main` through a pull request; production deploys from `main`.
