// End-to-end check in a real browser. Usage: node scripts/e2e.mjs <fixtures-dir> [screenshots-dir]
// Needs Playwright with a Chromium build (not a runtime dependency of the app).
// Fixtures: sine-440.wav, c-major-chord.wav, clicks-120.wav, long-90s.wav (60 s+ of synthetic audio; see README).
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const fixtures = path.resolve(process.argv[2] ?? 'fixtures');
const shots = process.argv[3] ? path.resolve(process.argv[3]) : null;
const PORT = 4173, URL = process.env.E2E_URL ?? `http://127.0.0.1:${PORT}/`; // set E2E_URL to test a deployed site instead of a local preview
const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1; };
const ok = (m) => console.log('ok  ', m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = process.env.E2E_URL ? { kill() {} } : spawn('node', ['scripts/serve.mjs', 'dist', String(PORT)], { stdio: 'ignore' });
process.on('exit', () => server.kill());
for (let i = 0; i < 50; i++) { try { if ((await fetch(URL)).ok) break; } catch { /* starting */ } await sleep(200); }

const rss = () => { try { return Number(execSync("ps -eo rss,args | grep -i '[c]hrom' | awk '{s+=$1} END {print s+0}'").toString()) / 1024; } catch { return 0; } };

const browser = await chromium.launch({ args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
const requests = [], sockets = [], errors = [];
page.on('request', (r) => requests.push({ t: Date.now(), url: r.url().replace(URL, '/'), type: r.resourceType() }));
page.on('websocket', (w) => sockets.push(w.url()));
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('dialog', (d) => d.accept('Chorus'));

await page.goto(URL);
await page.waitForSelector('.drop');
const csp = (await page.request.get(URL)).headers()['content-security-policy'] ?? '';
if (/unsafe-eval/.test(csp) || !/script-src 'self'/.test(csp)) fail('page CSP is not strict: ' + csp); else ok('page CSP is strict (no eval)');
{ // Neo Brut skin: dark by default, light with the system or ?theme=light, lime primary action with dark text
  const skin = await page.evaluate(() => ({ cls: document.documentElement.className, app: document.documentElement.dataset.app }));
  if (/skin-brutal/.test(skin.cls) && skin.app === 'tonic') ok(`Neo Brut Tonic skin applied (${skin.cls})`); else fail('Neo Brut skin missing: ' + JSON.stringify(skin));
  const p2 = await browser.newPage({ colorScheme: 'dark' }); await p2.goto(URL); await p2.waitForSelector('.drop');
  const dark = await p2.evaluate(() => ({ light: document.documentElement.classList.contains('theme-light'), bg: getComputedStyle(document.body).backgroundColor }));
  await p2.goto(URL + '?theme=light'); await p2.waitForSelector('.drop');
  const forced = await p2.evaluate(() => ({ light: document.documentElement.classList.contains('theme-light'), bg: getComputedStyle(document.body).backgroundColor }));
  await p2.close();
  if (!dark.light && dark.bg === 'rgb(24, 24, 24)' && forced.light && forced.bg === 'rgb(255, 243, 221)') ok('skin modes: dark with a dark system, light with ?theme=light'); else fail('skin modes wrong: ' + JSON.stringify({ dark, forced }));
}
const initial = requests.map((r) => r.url);
console.log('initial load requests:', initial.join(', '));
if (initial.some((u) => /wasm|worker/.test(u))) fail('the engine was loaded before a file was dropped'); else ok('the engine worker is lazy (not requested on first load)');

async function drop(file) {
  await page.setInputFiles('input[type=file]', path.join(fixtures, file));
  await page.waitForSelector('canvas.wave', { timeout: 30000 });
}
async function selectRegion(f0, f1) {
  await page.locator('canvas.wave').scrollIntoViewIfNeeded(); // results scroll into view after an analysis, like on a phone
  const box = await page.locator('canvas.wave').boundingBox();
  await page.mouse.move(box.x + box.width * f0, box.y + 100);
  await page.mouse.down(); await page.mouse.move(box.x + box.width * ((f0 + f1) / 2), box.y + 100, { steps: 5 }); await page.mouse.move(box.x + box.width * f1, box.y + 100, { steps: 5 }); await page.mouse.up();
}
async function analyseSelection() {
  const before = requests.length, r0 = rss();
  let peak = r0; const timer = setInterval(() => { peak = Math.max(peak, rss()); }, 100);
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Analyse selection' }).click();
  await page.waitForSelector('.results, .error', { timeout: 120000 });
  clearInterval(timer);
  if (await page.locator('.error').count()) { fail('the app showed an error: ' + (await page.locator('.error').first().innerText())); await browser.close(); server.kill(); process.exit(1); }
  const ms = Date.now() - t0;
  return { ms, newRequests: requests.slice(before).map((r) => r.url), rssBaseMb: r0, rssPeakMb: peak };
}
const text = async () => (await page.locator('.results').innerText()).replace(/\s+/g, ' ');

/* ---- 1. sine 440 Hz -> A ---- */
await drop('sine-440.wav');
await selectRegion(0.1, 0.9);
let run = await analyseSelection();
let t = await text();
console.log('first analysis requests:', run.newRequests.join(', '));
const topKey = await page.locator('.results .big').first().innerText();
if (/^A (major|minor)/.test(topKey) && /Ambiguous/.test(t)) ok(`440 Hz sine -> tonic A, flagged ambiguous (${topKey.split('\n')[0]})`); else fail('sine key: ' + topKey + ' | ' + t.slice(0, 200));
{ // viability of the selection (whole-file features computed once, answered on the page)
  const st = await page.locator('.status').innerText().catch(() => '');
  await page.waitForFunction(() => /viability \d+%/.test(document.querySelector('.status')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {});
  const v = (await page.locator('.status').innerText()).match(/viability (\d+)%/);
  if (v) ok(`selection viability shown (${v[1]}%)`); else fail('no viability for the selection: ' + st);
}
{ // Moshly radial dial v3: PLAY, ANALYSE (slots, active sel, input), SOURCE (upload, record, reset, recover); analysing from the menu opens the report
  const dial = page.getByRole('button', { name: 'Tonic actions' });
  const items = () => page.getByRole('menuitem').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  await dial.click(); await sleep(500);
  const top = await items();
  await page.getByRole('menuitem', { name: 'Analyse: more options' }).click(); await sleep(400);
  const an = await items();
  const inputLocked = await page.getByRole('menuitem', { name: 'Input' }).getAttribute('aria-disabled');
  await page.getByRole('menuitem', { name: 'Input' }).click({ force: true }); // aria-disabled (greyed) but still explains itself
  const popup = await page.getByRole('alertdialog').innerText().catch(() => '');
  const plans = await page.getByRole('alertdialog').getByRole('link', { name: 'See plans' }).count();
  await page.getByRole('alertdialog').getByRole('button', { name: 'OK' }).click({ timeout: 3000 }).catch((e) => console.log('OK click:', e.message.split('\n').slice(0, 6).join(' | ')));
  if (top.join() === 'Play selection,Analyse: more options,Source: more options' && an.join() === 'Active sel,Input') ok('radial dial: Play, Analyse (Active sel, Input), Source'); else fail('radial dial: ' + JSON.stringify({ top, an }));
  if (inputLocked === 'true' && /paid feature/i.test(popup) && plans === 1 && !(await page.getByRole('alertdialog').count())) ok('free plan: Input is greyed and opens the paid-feature popup with See plans'); else fail('Input lock: ' + JSON.stringify({ inputLocked, popup, plans }));
  await dial.click(); await sleep(500);
  await page.getByRole('menuitem', { name: 'Source: more options' }).click(); await sleep(400);
  const src = await items();
  await page.keyboard.press('Escape'); await sleep(300);
  if (src.join() === 'Upload,Record,Reset') ok('Source: Upload, Record, Reset (Recover once there are earlier scans)'); else fail('Source: ' + JSON.stringify(src));
  await dial.click(); await sleep(500);
  await page.getByRole('menuitem', { name: 'Analyse: more options' }).click(); await sleep(400);
  await page.getByRole('menuitem', { name: 'Active sel' }).click();
  const dlg = page.getByRole('dialog', { name: 'Report' });
  await dlg.waitFor({ timeout: 5000 }).catch(() => {});
  const key = await dlg.locator('.keyhero .big').innerText().catch(() => '');
  await page.keyboard.press('Escape'); await sleep(300);
  if (/^A /.test(key) && !(await page.getByRole('dialog').count())) ok(`Analyse › Active sel opens the report (${key}); Escape closes`); else fail('Analyse › Active sel report: ' + key);
}

const extra = run.newRequests.filter((u) => !/analysis\.worker/.test(u));
if (extra.length) fail('unexpected requests during first analysis: ' + extra.join(', ')); else ok('first analysis requested only the worker script (the Tonic Engine, no WASM)');
if (run.newRequests.some((u) => /\.wasm$/.test(u))) fail('a WASM file was fetched: third-party code in the shipped path?'); else ok('no WASM anywhere: the analysis is our own TypeScript');
{ const wcsp = (await page.request.get(URL + run.newRequests.find((u) => /analysis\.worker/.test(u)).replace(/^\//, ''))).headers()['content-security-policy'] ?? ''; if (/unsafe-eval|wasm-unsafe-eval/.test(wcsp)) fail('worker CSP still allows eval: ' + wcsp); else ok('worker runs under the strict CSP (no eval, no WASM)'); }

/* ---- 2. second analysis: zero requests ---- */
await selectRegion(0.2, 0.6);
run = await analyseSelection();
if (await page.locator('section.teaser').count() === 1 && await page.locator('section.explorer').count() === 0) ok('Simplified: Explorer shows only as a teaser'); else fail('free plan shows the Explorer');
if (run.newRequests.length) fail('second analysis made requests: ' + run.newRequests.join(', ')); else ok('second analysis: 0 network requests');
if (sockets.length) fail('WebSocket opened'); else ok('no WebSocket');

/* ---- 2b. double tap plays the selection; double tap elsewhere never clears it ---- */
await page.locator('canvas.wave').focus(); await page.keyboard.press('Escape');
await page.getByText('No selection yet').waitFor({ timeout: 5000 }).then(() => ok('Escape clears the draft'), () => fail('Escape did not clear the draft'));
await selectRegion(0.3, 0.6);
await page.locator('canvas.wave').scrollIntoViewIfNeeded();
const wbox = await page.locator('canvas.wave').boundingBox();
await page.mouse.dblclick(wbox.x + wbox.width * 0.45, wbox.y + 120);
await page.waitForSelector('button[aria-label=Stop]', { timeout: 5000 }).then(() => ok('double tap inside the selection plays it'), () => fail('double tap did not start playback'));
await page.mouse.dblclick(wbox.x + wbox.width * 0.45, wbox.y + 120);
await page.waitForSelector('button[aria-label=Play]', { timeout: 5000 }).then(() => ok('double tap again stops playback'), () => fail('playback did not stop'));
await page.mouse.dblclick(wbox.x + wbox.width * 0.9, wbox.y + 120);
await sleep(300);
if (await page.getByText('No selection yet').count()) fail('double tap outside cleared the selection'); else ok('double tap outside keeps the selection (no accidental loss)');
/* the selector forgives: missing the end handle by a few pixels still moves the end, and a shaky tap never replaces the selection */
const selText = async () => (await page.locator('.audio .muted').filter({ hasText: /Selection/ }).first().innerText()).match(/(\d+:\d+(?:\.\d)?) – (\d+:\d+(?:\.\d)?)/)?.slice(1, 3) ?? [];
const [s0] = await selText();
await page.mouse.move(wbox.x + wbox.width * 0.6 + 15, wbox.y + 120); await page.mouse.down();
await page.mouse.move(wbox.x + wbox.width * 0.7, wbox.y + 120, { steps: 6 }); await page.mouse.up();
const [s1, e1] = await selText();
if (s1 === s0 && e1 && e1 !== s0) ok(`dragging just outside the end handle moves the end and keeps the start (${s1} – ${e1})`); else fail(`end-handle drag lost the start: ${s0} -> ${s1} – ${e1}`);
await page.mouse.move(wbox.x + wbox.width * 0.05, wbox.y + 120); await page.mouse.down(); await page.mouse.move(wbox.x + wbox.width * 0.05 + 2, wbox.y + 121); await page.mouse.up();
const [s2, e2] = await selText();
if (s2 === s1 && e2 === e1) ok('a shaky tap away from the selection does not replace it'); else fail(`a tiny drag replaced the selection: ${s2} – ${e2}`);

/* ---- 2c. Simplified / Complicated: the paid look is locked on the free plan and unlocks with ?plan=solo (dev and preview hosts only) ---- */
await page.getByRole('button', { name: /^Complicated/ }).click({ force: true });
await page.waitForSelector('[role=alertdialog]', { timeout: 5000 }).then(async () => { ok('free plan: Complicated opens the paid-feature popup'); await page.getByRole('alertdialog').getByRole('button', { name: 'OK' }).click(); }, () => fail('no paid-feature popup'));
if (!/Solo\+/.test(await page.locator('body').innerText())) ok('no "Solo+" tag anywhere'); else fail('a Solo+ tag is still shown');
if (await page.getByRole('button', { name: 'Simplified' }).getAttribute('aria-pressed') === 'true') ok('free plan stays on Simplified'); else fail('free plan switched to Complicated');
const solo = await browser.newPage({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2 });
await solo.goto(URL + '?plan=solo');
await solo.setInputFiles('input[type=file]', path.join(fixtures, 'c-major-chord.wav'));
await solo.waitForSelector('canvas.wave', { timeout: 30000 });
await solo.getByRole('button', { name: /^Complicated/ }).click();
if (await solo.getByRole('button', { name: /^Complicated/ }).getAttribute('aria-pressed') === 'true' && (await solo.getByRole('alertdialog').count()) === 0) ok('solo plan: Complicated switches on, no paid popup'); else fail('solo plan could not switch');
await solo.waitForFunction(() => !document.body.innerText.includes('Rendering the spectrum'), null, { timeout: 30000 }).then(() => ok('spectrogram finished rendering'), () => fail('spectrogram never finished'));
const soloDrag = async (a, c) => { await solo.locator('canvas.wave').scrollIntoViewIfNeeded(); const bx = await solo.locator('canvas.wave').boundingBox(); await solo.mouse.move(bx.x + bx.width * a, bx.y + 120); await solo.mouse.down(); await solo.mouse.move(bx.x + bx.width * ((a + c) / 2), bx.y + 120, { steps: 3 }); await solo.mouse.move(bx.x + bx.width * c, bx.y + 120, { steps: 3 }); await solo.mouse.up(); };
for (let i = 0; i < 4; i++) { await soloDrag(0.05 + i * 0.22, 0.2 + i * 0.22); await solo.getByRole('button', { name: /^Save to slot/ }).click(); }
if (((await solo.locator('.slots').innerText()).match(/Selection \d/g) ?? []).length === 4) ok('Complicated: 4 selections saved'); else fail('solo did not get 4 slots');
await soloDrag(0.02, 0.04);
if (await solo.getByRole('button', { name: /^Save to slot/ }).count() === 0) ok('Complicated: a 5th selection is blocked (no free slot tile)'); else fail('5th slot allowed');
await solo.getByRole('button', { name: /^Analyse all saved/ }).click();
await solo.waitForSelector('section.explorer', { timeout: 120000 }).then(() => ok('Explorer appears with the Complicated look'), () => fail('no Explorer'));
if ((await solo.locator('.piano .pc').count()) === 12) ok('Explorer shows the 12 notes'); else fail('piano malformed');
await solo.getByRole('button', { name: 'Dark', exact: true }).click();
if (/phrygian|natural minor|harmonic/i.test(await solo.locator('section.explorer').innerText())) ok('Explorer proposes a scale for the Dark mood'); else fail('no scale text');
await solo.getByRole('button', { name: /^Play / }).first().click();
await solo.getByRole('button', { name: /^Stop / }).first().waitFor({ timeout: 12000 }).then(() => ok('Explorer audition starts'), () => fail('audition did not start'));
await solo.getByRole('button', { name: /^Stop / }).first().click({ timeout: 3000 }).catch(() => {}); // the audition may already have ended by itself
if (shots) await solo.screenshot({ path: path.join(shots, 'explorer.png'), fullPage: true });
{ // solo plan: Analyse › Slots › a slot opens its report; Input shows live peak / tuner / RTA; Reset; Recover with and without audio
  await solo.evaluate(() => window.scrollTo(0, 0));
  const dial = solo.getByRole('button', { name: 'Tonic actions' });
  const items = () => solo.getByRole('menuitem').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  await dial.click(); await sleep(500);
  await solo.getByRole('menuitem', { name: 'Analyse: more options' }).click(); await sleep(400);
  await solo.getByRole('menuitem', { name: 'Slots: more options' }).click(); await sleep(400);
  const slotItems = await items();
  await solo.getByRole('menuitem', { name: 'Selection 1' }).click();
  const rep = solo.getByRole('dialog', { name: 'Report' });
  await rep.locator('.keyhero .big').waitFor({ timeout: 60000 }).catch(() => {});
  const head = await rep.locator('.res-head h2').innerText().catch(() => '');
  if (slotItems.length === 4 && head === 'Selection 1') ok(`Analyse › Slots lists the 4 slots; Selection 1 opens its report (${await rep.locator('.keyhero .big').innerText()})`); else fail('Slots › report: ' + JSON.stringify({ slotItems, head }));
  await solo.keyboard.press('Escape'); await sleep(300);
  // Input, with the browser's fake microphone (a periodic beep)
  await dial.click(); await sleep(500);
  await solo.getByRole('menuitem', { name: 'Analyse: more options' }).click(); await sleep(400);
  await solo.getByRole('menuitem', { name: 'Input' }).click();
  const inp = solo.getByRole('dialog', { name: 'Input' });
  await inp.waitFor({ timeout: 5000 }).catch(() => {});
  await solo.waitForFunction(() => /[+-]\d+\.\d dBFS/.test(document.querySelector('.in-peak')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
  const hz = await solo.waitForFunction(() => /\d+\.\d Hz/.test(document.querySelector('.in-tuner')?.textContent ?? ''), null, { timeout: 8000 }).then(() => true, () => false);
  const peak = await inp.locator('.in-peak').innerText().catch(() => '');
  const tuner = await inp.locator('.in-tuner').innerText().catch(() => '');
  const bars = await inp.locator('canvas.rta').evaluate((c) => { const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }).catch(() => 0);
  if (/dBFS/.test(peak) && /[+-]\d/.test(peak) && bars > 100) ok(`Input: live peak (${peak.split('\n')[1] ?? ''}) and RTA bars drawn${hz ? `, tuner ${tuner.replace(/\s+/g, ' ').slice(6, 40)}` : ' (no stable pitch from the fake beep)'}`); else fail('Input screen: ' + JSON.stringify({ peak, tuner, bars }));
  await inp.getByRole('button', { name: 'Close the input' }).click(); await sleep(300);
  if (!(await solo.getByRole('dialog').count())) ok('Input closes'); else fail('Input did not close');
  // Reset, then Recover › Last scan (audio kept)
  await sleep(800); // let the scan save settle
  await dial.click(); await sleep(500);
  await solo.getByRole('menuitem', { name: 'Source: more options' }).click(); await sleep(400);
  await solo.getByRole('menuitem', { name: 'Reset' }).click();
  const home = await solo.waitForSelector('.home', { timeout: 5000 }).then(() => true, () => false);
  if (home) ok('Source › Reset goes back to the start screen'); else fail('Reset did not go home');
  const recTry = async () => {
    await solo.getByRole('button', { name: 'Tonic actions' }).click(); await sleep(500);
    await solo.getByRole('menuitem', { name: 'Source: more options' }).click(); await sleep(400);
    await solo.getByRole('menuitem', { name: 'Recover: more options' }).click(); await sleep(400);
    await solo.getByRole('menuitem', { name: 'Last scan' }).click();
  };
  await recTry();
  const back = await solo.waitForSelector('canvas.wave', { timeout: 15000 }).then(() => true, () => false);
  const repBack = await solo.getByRole('dialog', { name: 'Report' }).count();
  if (back && repBack) ok('Recover › Last scan brings back the waveform, the slots and the report'); else fail('recover with audio: ' + JSON.stringify({ back, repBack }));
  await solo.keyboard.press('Escape'); await sleep(300);
  // the browser drops the audio: the results still come back, with the note
  await solo.evaluate(() => new Promise((res) => { const r = indexedDB.open('tonic', 1); r.onsuccess = () => { const t = r.result.transaction('audio', 'readwrite'); t.objectStore('audio').clear(); t.oncomplete = () => res(null); }; }));
  await dial.click(); await sleep(500);
  await solo.getByRole('menuitem', { name: 'Source: more options' }).click(); await sleep(400);
  await solo.getByRole('menuitem', { name: 'Reset' }).click(); await solo.waitForSelector('.home', { timeout: 5000 });
  await recTry();
  const note = await solo.getByRole('dialog', { name: 'Report' }).locator('.notice').innerText({ timeout: 5000 }).catch(() => '');
  const k2 = await solo.getByRole('dialog', { name: 'Report' }).locator('.keyhero .big').innerText({ timeout: 3000 }).catch(() => '');
  if (/browser removed the audio/.test(note) && k2) ok(`Recover without the audio: results (${k2}) and the browser note`); else fail('recover without audio: ' + JSON.stringify({ note, k2 }));
}
await solo.close();
/* free plan: the Explorer is a teaser */


/* ---- 3. zoom, pan and 3 slots ---- */
await page.locator('canvas.wave').hover();
await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control');
const zoomLabel = await page.locator('text=/Zoom [0-9.]+×/').first().innerText();
if (!/Zoom 1\.0×/.test(zoomLabel)) ok(`ctrl+wheel zoom works (${zoomLabel})`); else fail('ctrl+wheel did not zoom');
await page.getByRole('button', { name: 'Fit' }).click();
// Slot 1 by tap (the accessible fallback), slot 2 by dragging the selection's label onto the free tile.
await selectRegion(0.1, 0.25); await page.getByRole('button', { name: /^Save to slot/ }).click();
await selectRegion(0.38, 0.53);
{
  const wb = await page.locator('canvas.wave').boundingBox(), tile = await page.locator('[data-slot-index="1"]').boundingBox();
  await page.mouse.move(wb.x + wb.width * 0.38 + 30, wb.y + 14); await page.mouse.down();
  await page.mouse.move(wb.x + wb.width * 0.38 + 30, wb.y + 120, { steps: 6 });
  const ghost = await page.locator('.carry-ghost').count();
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2, { steps: 8 }); await page.mouse.up();
  if (ghost === 1) ok('drag: the selection label picks the selection up (ghost shown)'); else fail('no carry ghost while dragging the label');
}
const slotText = await page.locator('.slots').innerText();
if ((slotText.match(/Selection \d/g) ?? []).length === 2) ok('Simplified: 2 selections saved'); else fail('slots: ' + slotText);
await selectRegion(0.05, 0.08);
if (await page.getByRole('button', { name: /^Save to slot/ }).count() === 0) ok('Simplified: a 3rd selection is blocked (no free slot tile)'); else fail('3rd slot was allowed');
{ // drag from inside the selection, straight down onto slot 1: it replaces slot 1 (a sideways drag would only move the selection)
  await selectRegion(0.7, 0.8);
  const wb = await page.locator('canvas.wave').boundingBox(), tile = await page.locator('[data-slot-index="0"]').boundingBox(), x = wb.x + wb.width * 0.75;
  await page.mouse.move(x, wb.y + 100); await page.mouse.down(); await page.mouse.move(x, wb.y + 200, { steps: 6 });
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2, { steps: 8 }); await page.mouse.up();
  const t1 = await page.locator('[data-slot-index="0"]').innerText();
  if (/0:4[0-9]/.test(t1) && !(await page.locator('.carry-ghost').count())) ok('drag down from inside the selection onto a saved slot replaces it'); else fail('replace by drag: ' + t1.replace(/\s+/g, ' '));
  await selectRegion(0.1, 0.25); // put slot 1 back for the checks below
  const wb2 = await page.locator('canvas.wave').boundingBox(), x2 = wb2.x + wb2.width * 0.17;
  await page.mouse.move(x2, wb2.y + 100); await page.mouse.down(); await page.mouse.move(x2, wb2.y + 200, { steps: 6 });
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2, { steps: 8 }); await page.mouse.up();
}
{ await page.locator('canvas.wave').scrollIntoViewIfNeeded(); const wb = await page.locator('canvas.wave').boundingBox(); await page.mouse.dblclick(wb.x + wb.width * 0.17, wb.y + 120); }
await page.waitForSelector('button[aria-label=Stop]', { timeout: 5000 }).then(() => ok('double tap on a saved selection plays it'), () => fail('saved selection did not play'));
await page.mouse.dblclick(wbox.x + wbox.width * 0.17, wbox.y + 120);
await page.reload(); await drop('sine-440.wav');
if ((await page.locator('.slots').innerText()).match(/Selection \d/g)?.length === 2) ok('selections persisted after reload (time ranges only)'); else fail('slots not restored');
await page.getByRole('button', { name: /Analyse all saved/ }).click();
await page.waitForFunction(() => document.querySelectorAll('.tabs [role=tab]').length === 2, null, { timeout: 120000 });
ok('Analyse all saved produced 2 result tabs');
if (shots) await page.screenshot({ path: path.join(shots, 'loaded-3-slots.png'), fullPage: true });

/* ---- 4. other fixtures ---- */
await page.reload(); await drop('clicks-120.wav'); await selectRegion(0.05, 0.6); await analyseSelection(); t = await text();
const bpm = Number(/BPM ([0-9.]+)/.exec(t)?.[1]);
if (Math.abs(bpm - 120) <= 1) ok(`120 BPM clicks -> ${bpm}`); else fail('bpm: ' + t.slice(0, 300));

await page.reload(); await drop('c-major-chord.wav'); await selectRegion(0.1, 0.5); await analyseSelection(); t = await text();
if (/C major/.test(t.split('Notes in the audio')[0])) ok('C major chord -> C major in the candidate list'); else fail('chord: ' + t.slice(0, 300));
if (shots) await page.screenshot({ path: path.join(shots, 'results.png'), fullPage: true });
const dl = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export JSON' }).click();
const json = JSON.parse(await (await import('node:fs/promises')).readFile(await (await dl).path(), 'utf8'));
if (json.schema === 'tonic.result/1' && json.key.candidates.length >= 3) ok('JSON export is valid'); else fail('export malformed');

/* ---- 5. 60 s analysis: time + memory ---- */
await page.reload(); await drop('long-90s.wav');
await page.getByRole('button', { name: /Analyse whole file/ }).click();
await page.waitForSelector('.results .warn, .results', { timeout: 120000 });
await page.getByRole('button', { name: /Analyse whole file/ }).click();
await page.waitForSelector('.results');
await page.reload(); await drop('clicks-120.wav'); // 60 s file, whole region
const rssBase = rss(); let rssPeak = rssBase; const timer = setInterval(() => { rssPeak = Math.max(rssPeak, rss()); }, 50);
const tStart = Date.now();
await page.getByRole('button', { name: /^Analyse whole file/ }).click();
await page.waitForSelector('.results', { timeout: 180000 });
const full = Date.now() - tStart; clearInterval(timer);
const analysisMs = Number(/Analysed in ([0-9.]+) s/.exec(await text())?.[1]) * 1000;
console.log(JSON.stringify({ measure: '60 s whole-file analysis (after a warm load)', clickToResultsMs: full, workerAnalysisMs: analysisMs, browserRssBaselineMb: Math.round(rssBase), browserRssPeakMb: Math.round(rssPeak), browserRssDeltaMb: Math.round(rssPeak - rssBase) }));

/* ---- Cancel a running analysis: no result, no error, and the next analysis still works ---- */
await page.reload(); await drop('long-90s.wav');
await page.getByRole('button', { name: /Analyse whole file/ }).click();
await page.getByRole('button', { name: 'Cancel', exact: true }).click({ timeout: 5000 }).then(() => ok('Cancel button is shown while an analysis runs'), () => fail('no Cancel button while busy'));
await sleep(1500);
if ((await page.locator('.progress').count()) === 0 && (await page.locator('.results').count()) === 0 && (await page.locator('.error').count()) === 0) ok('cancelled analysis leaves no result, no error and no progress bar'); else fail('state after Cancel is wrong');
await page.getByRole('button', { name: /Analyse whole file/ }).click();
await page.waitForSelector('.results', { timeout: 120000 }).then(() => ok('analysis works again after a Cancel (fresh worker)'), () => fail('analysis hung after Cancel'));

/* ---- Narrow phone (320 px): nothing pushes the page sideways, with a file loaded and an analysis running ---- */
{
  const ph = await browser.newPage({ viewport: { width: 320, height: 640 } });
  await ph.goto(URL); await ph.setInputFiles('input[type=file]', path.join(fixtures, 'clicks-120.wav')); await ph.waitForSelector('canvas.wave', { timeout: 30000 });
  await ph.getByRole('button', { name: /Analyse whole file/ }).click(); await ph.waitForSelector('.results', { timeout: 120000 });
  const over = await ph.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (over <= 0) ok('320 px wide: no horizontal scroll'); else fail(`320 px wide: page overflows by ${over}px`);
  // a result for a file that was replaced while it was analysing must not appear under the new file
  await ph.getByRole('button', { name: /Analyse whole file/ }).click();
  await ph.setInputFiles('input[type=file]', path.join(fixtures, 'sine-440.wav')); await ph.waitForSelector('.fname:has-text("sine-440")', { timeout: 30000 });
  await sleep(4000);
  if ((await ph.locator('.results').count()) === 0 && (await ph.locator('.progress').count()) === 0) ok('replacing the file during an analysis drops the stale result'); else fail('stale result or progress bar after replacing the file');
  await ph.close();
}

/* ---- Recording from the microphone (Chromium's fake device): both looks, nothing leaves the page ---- */
for (const [look, query] of [['Simplified', ''], ['Complicated', '?plan=solo']]) {
  const ctx = await browser.newContext({ permissions: ['microphone'], viewport: { width: 1280, height: 1000 } });
  const rp = await ctx.newPage(); const recErrors = [], recRequests = [];
  rp.on('pageerror', (e) => recErrors.push(e.message)); rp.on('console', (m) => { if (m.type() === 'error') recErrors.push(m.text()); });
  rp.on('request', (r) => recRequests.push(r.url()));
  await rp.goto(URL + query); await rp.waitForSelector('.drop');
  await rp.getByRole('button', { name: 'Record with the microphone' }).click();
  await rp.waitForSelector('.recorder.live', { timeout: 10000 }).then(() => ok(`${look}: recording starts (red strip, timer)`), () => fail(`${look}: recording did not start`));
  const before = recRequests.length; await sleep(2500);
  const clock = await rp.locator('.rec-time').innerText();
  await rp.getByRole('button', { name: /^Stop/ }).click();
  await rp.waitForSelector('canvas.wave', { timeout: 30000 }).then(() => ok(`${look}: the take opens in the waveform (clock showed ${clock})`), () => fail(`${look}: no waveform after recording`));
  if (!/Recording \d{4}-\d\d-\d\d/.test(await rp.locator('.fname').innerText())) fail(`${look}: recording has no dated name`);
  // Only the app's own engine worker script may load (the whole-file features for the viability start once the take opens).
  const recExtra = recRequests.slice(before).filter((u) => !/\/assets\/analysis\.worker-[\w-]+\.js$/.test(u));
  if (recExtra.length) fail(`${look}: recording made requests: ` + recExtra.join(', '));
  await rp.getByRole('button', { name: 'Record', exact: true }).waitFor({ timeout: 5000 }).then(() => ok(`${look}: Record is also there once a file is loaded`), () => fail(`${look}: no Record button with a file loaded`));
  if (recErrors.length) fail(`${look}: errors while recording: ` + recErrors.join(' | '));
  await ctx.close();
}

/* ---- A browser that rejects AudioContext({ sampleRate }) (Safari): decoding falls back to the device rate and the audio is resampled, so the analysis still runs ---- */
{
  const ctx = await browser.newContext();
  const rp = await ctx.newPage();
  await rp.addInitScript(() => {
    const Real = window.AudioContext;
    window.AudioContext = class extends Real { constructor(o) { if (o && o.sampleRate) throw new DOMException('rate not supported', 'NotSupportedError'); super(); } };
  });
  await rp.goto(URL); await rp.waitForSelector('.drop');
  await rp.setInputFiles('input[type=file]', path.join(fixtures, 'c-major-chord.wav'));
  await rp.waitForSelector('canvas.wave', { timeout: 30000 });
  await rp.getByRole('button', { name: /^Analyse whole file/ }).click();
  await rp.waitForSelector('.results, .error', { timeout: 60000 });
  if (await rp.locator('.error').count()) fail('rejected sampleRate: analysis failed: ' + await rp.locator('.error').innerText()); else ok('rejected sampleRate: the audio is resampled and the analysis runs');
  await ctx.close();
}

/* ---- Inside Browshly (moshly.io frame): only moshly.io may frame it, it tells the bar its colours and takes the plan from the hub ---- */
{
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  const hub = await ctx.newPage(); const hubErrors = [];
  hub.on('pageerror', (e) => hubErrors.push(e.message));
  await hub.route('https://moshly.io/app', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>hub</title><iframe id="f" src="${URL}" style="width:400px;height:800px;border:0" allow="microphone"></iframe><script>window.msgs=[];addEventListener('message',(e)=>{window.msgs.push({o:e.origin,d:e.data})})</script>` }));
  await hub.goto('https://moshly.io/app');
  const frame = hub.frameLocator('#f');
  await frame.locator('.drop').waitFor({ timeout: 15000 }).then(() => ok('framed by moshly.io: Tonic loads (frame-ancestors allows the hub)'), () => fail('Tonic did not load inside the hub frame'));
  if (await frame.locator('.app.framed').count()) ok('framed: own logo hidden, privacy pill kept'); else fail('framed class missing');
  const theme = await hub.evaluate(() => window.msgs.find((m) => m.d && m.d.type === 'moshly:theme'));
  const frameLight = await frame.locator('html').evaluate((h) => h.classList.contains('theme-light'));
  if (theme && theme.d.theme.background && theme.d.theme.scheme === (frameLight ? 'light' : 'dark')) ok(`framed: asked the Browshly bar for the app colours (${theme.d.theme.scheme})`); else fail('no moshly:theme message, or its scheme does not match the skin mode');
  await hub.evaluate(() => document.getElementById('f').contentWindow.postMessage({ type: 'moshly:plan', plan: 'solo' }, '*'));
  await sleep(300);
  const strangers = await ctx.newPage(); await strangers.route('https://evil.example/', (r) => r.fulfill({ contentType: 'text/html', body: `<iframe id="f" src="${URL}"></iframe>` }));
  await strangers.goto('https://evil.example/'); await sleep(1500);
  if (await strangers.frames()[1]?.locator('.drop').count().catch(() => 0)) fail('another site could frame Tonic'); else ok('another site cannot frame Tonic');
  await frame.locator('input[type=file]').setInputFiles(path.join(fixtures, 'sine-440.wav'));
  await frame.locator('canvas.wave').waitFor({ timeout: 30000 });
  if ((await frame.getByRole('button', { name: /^Complicated/ }).getAttribute('aria-disabled')) === 'true') fail('plan from the hub did not unlock Complicated'); else ok('plan sent by the hub (solo) unlocks Complicated');
  await frame.getByRole('button', { name: /^Complicated/ }).click();
  if (await frame.getByRole('button', { name: /^Complicated/ }).getAttribute('aria-pressed') === 'true') ok('framed: Complicated switches on'); else fail('Complicated did not switch on');
  const href = await frame.locator('a[href*="moshly.io/pricing"]').count();
  if (hubErrors.length) fail('hub page errors: ' + hubErrors.join(' | ')); void href;
  await ctx.close();
}

console.log(errors.length ? 'console/page errors:\n' + errors.join('\n') : 'no console or page errors');
if (errors.length) fail('console errors');
await browser.close(); server.kill();
console.log(process.exitCode ? 'E2E FAILED' : 'E2E PASSED');
