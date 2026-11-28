# Tonic in the Moshly hub

Tonic is a **free, static, no-sign-in app**, like Fifth Sense and Time: it has no backend and no account. This page lists what is done in this repo and what the hub (`Moshly-Site`) still needs.

## Done in Tonic

- `src/lib/moshlyShell.ts` is the vendored copy of `modules/MoshlyShell` (`emptytown/moshly-modules`; do not edit it, copy it again). The app creates `createMoshlyShell({ app: 'tonic' })`.
- `public/_headers` sends `Content-Security-Policy: frame-ancestors 'self' https://moshly.io`, so only moshly.io can frame the app (the e2e checks that moshly.io can and another site cannot).
- Inside the frame: the app asks the Browshly bar to take its colours (`moshly:theme`, read from the page background), hides its own logo (the bar shows the icon and name) and keeps the "nothing is uploaded" pill. Links to moshly.io use `shell.hubLinkTarget` so they leave the frame.
- **Plan**: Tonic does not sign anyone in, so it cannot read `user.plan` from SSO verify. Instead it accepts `{ type: 'moshly:plan', plan: '<plan>' }` posted by the parent window, only from `https://moshly.io` and only from `window.parent` (`planFromMessage`, unit-tested). Without it the app runs as `free` and the Complicated look stays locked. This is a product nudge, not security: Complicated is a visual option, nothing that costs money.
- The Record button needs the microphone: `Permissions-Policy: microphone=(self)` here, and `allow="microphone"` on the frame (below).

## To do in Moshly-Site

1. `moshly-apps.js` catalog entry (and the same card in `dashboard-logic.js` / `launcher.html`, see `docs/APP_CONNECTION.md`):
   ```js
   {
     slug: 'tonic', name: 'Tonic', description: 'Key, scale, BPM and loudness, in your browser',
     status: 'live', iconAsset: '/assets/moshly-tonic-logo-svg.svg', iconBrutal: '/assets/neo-brut-icons/tonic.png', url: 'https://tonic.moshly.io',
     shell: true, origin: 'https://tonic.moshly.io', entry: '/',   // no sign-in: entry '/' as Fifth Sense
     type: 'Free', categories: ['Music', 'Learning']
   }
   ```
2. `app.html`, where the iframe is created: `iframe.allow = 'clipboard-read; clipboard-write; fullscreen; microphone'` (only needed for Tonic's Record button; granting it to every app is wider than necessary, so add it per app, e.g. from a `permissions` field of the catalog entry).
3. Hand the plan over: after the frame loads, post the signed-in user's plan to it: `iframe.contentWindow.postMessage({ type: 'moshly:plan', plan }, app.origin)`. Also re-send it when the frame sends `moshly:ready` if you add one. Without this step everyone sees Tonic as free.
4. `apps/tonic.html` presentation page (copy `apps/fifthsense.html`), icon SVG and neo-brut PNG (`assets/moshly-tonic-logo-svg.svg`, `assets/neo-brut-icons/tonic.png`; the app uses a violet "T" mark), `sitemap.xml`, `sw.js` if it lists apps, and a "Homepage News" entry in both `index.html` and `news.html` (see `docs/STANDARDS.md`).
5. `_headers` already allows `frame-src https://*.moshly.io`.

## To do outside the code

- Cloudflare Pages custom domain `tonic.moshly.io` for the Pages project (DNS in the moshly.io zone).
- Trademark/name check for "Tonic" before the public launch (still open).
- Merge `general-tuning` to `main` through a pull request; production deploys from `main`.
