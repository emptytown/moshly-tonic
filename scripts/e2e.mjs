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
{ // skins: Neo Brut night by default whatever the system says; day and Legacy from the launch URL
  const skin = await page.evaluate(() => ({ cls: document.documentElement.className, app: document.documentElement.dataset.app, bg: getComputedStyle(document.body).backgroundColor }));
  if (/skin-brutal/.test(skin.cls) && skin.app === 'tonic' && skin.bg === 'rgb(24, 24, 24)') ok('Neo Brut night by default'); else fail('default skin: ' + JSON.stringify(skin));
  const p2 = await browser.newPage({ colorScheme: 'dark' }); await p2.goto(URL + '?skin=neo'); await p2.waitForSelector('.drop');
  const neo = await p2.evaluate(() => ({ cls: document.documentElement.className, bg: getComputedStyle(document.body).backgroundColor }));
  await p2.goto(URL + '?skin=neo&theme=light'); await p2.waitForSelector('.drop');
  const neoLight = await p2.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await p2.goto(URL + '?skin=legacy&theme=light'); await p2.waitForSelector('.drop');
  const legacyLight = await p2.evaluate(() => getComputedStyle(document.body).backgroundColor);
  if (legacyLight === 'rgb(245, 246, 250)') ok('Legacy day'); else fail('legacy day: ' + legacyLight);
  await p2.close();
  if (/skin-brutal/.test(neo.cls) && neo.bg === 'rgb(24, 24, 24)' && neoLight === 'rgb(255, 243, 221)') ok('Neo Brut with ?skin=neo (night and day)'); else fail('neo skin: ' + JSON.stringify({ neo, neoLight }));
}
{ // Recover is offered on the opening screen even with nothing stored, and says why the list is empty
  await page.getByRole('button', { name: 'Recover a scan' }).click();
  const empty = page.getByRole('dialog', { name: 'Earlier scans' });
  const said = await empty.getByText('No scans are stored here yet').waitFor({ timeout: 5000 }).then(() => true, () => false);
  await page.keyboard.press('Escape');
  if (said) ok('opening screen: Recover a scan is always there and explains an empty list'); else fail('no explanation for an empty scan list');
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
  // A selection is analysed from its slot (there is no separate Analyse selection button): save it, analyse, then free the slot.
  await page.getByRole('button', { name: /^Save to slot/ }).first().click();
  const tile = page.locator('.slot.tile').last();
  await tile.getByRole('button', { name: /^Analyse / }).click();
  await page.waitForSelector('.results, .error', { timeout: 120000 });
  await tile.getByRole('button', { name: /^Delete / }).click();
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
  await selectRegion(0.1, 0.9); // the analysed selection went through a slot, so select again
  const st = await page.locator('.status').innerText().catch(() => '');
  await page.waitForFunction(() => /viability \d+%/.test(document.querySelector('.status')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {});
  const v = (await page.locator('.status').innerText()).match(/viability (\d+)%/);
  if (v) ok(`selection viability shown (${v[1]}%)`); else fail('no viability for the selection: ' + st);
}
{ // v2.5 results, Simplified on the free plan: Notes played and Chords blurred; a tap (or More Complication) explains the paid look
  const locked = await page.locator('.locked-card').count();
  await page.locator('.locked-card').first().click();
  const pop = await page.getByRole('alertdialog').innerText({ timeout: 3000 }).catch(() => '');
  await page.getByRole('alertdialog').getByRole('button', { name: 'OK' }).click().catch(() => {});
  await page.getByRole('button', { name: /More Complication/ }).click({ force: true });
  const pop2 = await page.getByRole('alertdialog').count();
  await page.getByRole('alertdialog').getByRole('button', { name: 'OK' }).click().catch(() => {});
  const noDial = (await page.getByRole('button', { name: 'Tonic actions' }).count()) === 0;
  if (locked === 2 && /paid feature/i.test(pop) && pop2 === 1 && noDial) ok('Simplified results: Notes played and Chords blurred, tap and More Complication open the paid popup; no radial menu'); else fail('simplified results: ' + JSON.stringify({ locked, pop, pop2, noDial }));
}

const extra = run.newRequests.filter((u) => !/analysis\.worker/.test(u));
if (extra.length) fail('unexpected requests during first analysis: ' + extra.join(', ')); else ok('first analysis requested only the worker script (MCore, no WASM)');
if (run.newRequests.some((u) => /\.wasm$/.test(u))) fail('a WASM file was fetched: third-party code in the shipped path?'); else ok('no WASM anywhere: the analysis is our own TypeScript');
{ const wcsp = (await page.request.get(URL + run.newRequests.find((u) => /analysis\.worker/.test(u)).replace(/^\//, ''))).headers()['content-security-policy'] ?? ''; if (/unsafe-eval|wasm-unsafe-eval/.test(wcsp)) fail('worker CSP still allows eval: ' + wcsp); else ok('worker runs under the strict CSP (no eval, no WASM)'); }

/* ---- 2. second analysis: zero requests ---- */
await selectRegion(0.2, 0.6);
run = await analyseSelection();
if (await page.locator('section.explorer').count() === 0 && await page.getByRole('button', { name: /More Complication/ }).count() === 1) ok('Simplified: no Explorer, More Complication offered'); else fail('free plan shows the Explorer');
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
if ((await solo.locator('.slot.tile').count()) === 4) ok('Complicated: 4 selections saved'); else fail('solo did not get 4 slots');
await soloDrag(0.02, 0.04);
if (await solo.getByRole('button', { name: /^Save to slot/ }).count() === 0) ok('Complicated: a 5th selection is blocked (no free slot tile)'); else fail('5th slot allowed');
await solo.getByRole('button', { name: /^Analyse all saved/ }).click();
await solo.waitForSelector('section.explorer', { timeout: 120000 }).then(() => ok('Explorer appears with the Complicated look'), () => fail('no Explorer'));
if ((await solo.locator('.piano .pc').count()) === 12) ok('Explorer shows the 12 notes'); else fail('piano malformed');
await solo.getByRole('button', { name: 'Dark', exact: true }).click();
if (/phrygian|natural minor|harmonic/i.test(await solo.locator('section.explorer').innerText())) ok('Explorer proposes a scale for the Dark mood'); else fail('no scale text');
{ // the BPM field takes a typed number (it used to clamp on every key: 120 became 240)
  await solo.waitForFunction(() => document.querySelectorAll('.res-tabs button').length === 4 && !document.querySelector('.progress'), null, { timeout: 60000 }); // each new result resets the field
  const f = solo.locator('.bpm input'); await f.fill(''); await f.pressSequentially('95'); await f.press('Tab');
  if (await f.inputValue() === '95') ok('Explorer BPM can be typed'); else fail('typed BPM 95 became ' + await f.inputValue());
}
await solo.getByRole('button', { name: /^Play / }).first().click();
await solo.getByRole('button', { name: /^Stop / }).first().waitFor({ timeout: 12000 }).then(() => ok('Explorer audition starts'), () => fail('audition did not start'));
await solo.getByRole('button', { name: /^Stop / }).first().click({ timeout: 3000 }).catch(() => {}); // the audition may already have ended by itself
if (shots) await solo.screenshot({ path: path.join(shots, 'explorer.png'), fullPage: true });
{ // solo plan (Complicated): no blur, Explorer with collapsible sections, Input, Recover with and without the audio
  await solo.evaluate(() => window.scrollTo(0, 0));
  const blur = await solo.locator('.locked-card').count(), collapsible = await solo.locator('section.explorer details.collapse').count();
  if (blur === 0 && collapsible === 2) ok('Complicated results: nothing blurred; Progressions and Related keys collapsible'); else fail('complicated results: ' + JSON.stringify({ blur, collapsible }));
  // Input, with the browser's fake microphone (a periodic beep)
  await solo.getByRole('button', { name: 'Input · live' }).click();
  const inp = solo.getByRole('dialog', { name: 'Input' });
  await inp.waitFor({ timeout: 5000 }).catch(() => {});
  await solo.waitForFunction(() => /[+-]\d+\.\d dBFS/.test(document.querySelector('.in-peak')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
  const peak = await inp.locator('.in-peak').innerText().catch(() => '');
  const bars = await inp.locator('canvas.rta').evaluate((c) => { const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }).catch(() => 0);
  if (/dBFS/.test(peak) && bars > 100) ok('Input (Complicated): live peak and RTA bars drawn'); else fail('Input screen: ' + JSON.stringify({ peak, bars }));
  await solo.waitForFunction(() => /LAeq\s*[+-]\d+\.\d/.test(document.querySelector('.in-levels')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
  const lv = await inp.locator('.in-levels').innerText().catch(() => '');
  if (/LAF[\s\S]*[+-]\d+\.\d[\s\S]*LAeq[\s\S]*\d+ s[\s\S]*LCpeak/.test(lv)) ok('Input: A-weighted meter reads (LAF, LAS, LAeq, LCpeak)'); else fail('Input meter: ' + JSON.stringify(lv));
  await inp.getByRole('button', { name: 'Close the input' }).click(); await sleep(300);
  if (!(await solo.getByRole('dialog').count())) ok('Input closes from the red button'); else fail('Input did not close');
  // a second file, then Recover a scan brings the first back (audio kept)
  await sleep(800);
  await solo.setInputFiles('input[type=file]', path.join(fixtures, 'sine-440.wav')); await solo.waitForFunction(() => /sine-440/.test(document.querySelector('.fname')?.textContent ?? ''));
  await solo.getByRole('button', { name: 'Recover a scan' }).click();
  const hist = solo.getByRole('dialog', { name: 'Earlier scans' });
  await hist.getByRole('button', { name: /^c-major-chord/ }).click();
  const back = await solo.waitForFunction(() => /c-major-chord/.test(document.querySelector('.fname')?.textContent ?? ''), null, { timeout: 15000 }).then(() => true, () => false);
  const keyBack = await solo.locator('.results .keyhero .big').innerText({ timeout: 5000 }).catch(() => '');
  if (back && keyBack) ok(`Recover a scan brings back the file, its slots and results (${keyBack})`); else fail('recover with audio: ' + JSON.stringify({ back, keyBack }));
  // the browser drops the audio: the results still come back, with the note
  await solo.evaluate(() => new Promise((res) => { const r = indexedDB.open('tonic', 1); r.onsuccess = () => { const t = r.result.transaction('audio', 'readwrite'); t.objectStore('audio').clear(); t.oncomplete = () => res(null); }; }));
  await solo.setInputFiles('input[type=file]', path.join(fixtures, 'sine-440.wav')); await solo.waitForFunction(() => /sine-440/.test(document.querySelector('.fname')?.textContent ?? ''));
  await sleep(500);
  await solo.getByRole('button', { name: 'Recover a scan' }).click();
  await solo.getByRole('dialog', { name: 'Earlier scans' }).getByRole('button', { name: /^c-major-chord/ }).first().click();
  const note = await solo.locator('.notice').innerText({ timeout: 5000 }).catch(() => '');
  const k2 = await solo.locator('.results .keyhero .big').innerText({ timeout: 3000 }).catch(() => '');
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
if ((await page.locator('.slot.tile').count()) === 2) ok('Simplified: 2 selections saved'); else fail('slots: ' + slotText);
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
if ((await page.locator('.slot.tile').count()) === 2) ok('selections persisted after reload (time ranges only)'); else fail('slots not restored');
await page.getByRole('button', { name: /Analyse all saved/ }).click();
await page.waitForFunction(() => document.querySelectorAll('.res-tabs [role=tab]').length === 2, null, { timeout: 120000 });
ok('Analyse all saved produced 2 result tabs');
await page.getByRole('button', { name: /^Analyse what is outside the slots/ }).click();
await page.waitForFunction(() => [...document.querySelectorAll('.res-tabs [role=tab]')].some((t) => t.textContent === 'Excluded'), null, { timeout: 120000 })
  .then(async () => { const h = await page.locator('.res-head').innerText(); if (/Outside the slots, joined/.test(h)) ok('Excluded analyses what is outside the slots'); else fail('Excluded head: ' + h); }, () => fail('Excluded gave no result'));
if (await page.locator('.sel-top .rbtn.rec-start').count() && await page.getByRole('button', { name: 'New file' }).count()) ok('file bar: round New File and Record'); else fail('file bar buttons missing');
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

/* ---- Safari-like decoder that refuses the file: a WAV (here 24-bit, as sample packs ship) is still read by Tonic itself ---- */
{
  const ctx = await browser.newContext();
  const sp = await ctx.newPage();
  await sp.addInitScript(() => { BaseAudioContext.prototype.decodeAudioData = function () { return Promise.reject(new DOMException('Decoding failed', 'EncodingError')); }; });
  const w24 = path.join(process.env.TMPDIR ?? '/tmp', `tonic-e2e-24bit-${process.pid}.wav`);
  execSync(`ffmpeg -v error -y -i "${path.join(fixtures, 'c-major-chord.wav')}" -ac 2 -c:a pcm_s24le "${w24}"`);
  await sp.goto(URL); await sp.waitForSelector('.drop');
  await sp.setInputFiles('input[type=file]', w24);
  await sp.waitForSelector('canvas.wave, .error', { timeout: 30000 });
  if (await sp.locator('.error').count()) fail('24-bit WAV with the browser decoder refusing: ' + await sp.locator('.error').innerText());
  else {
    await sp.getByRole('button', { name: /^Analyse whole file/ }).click();
    await sp.waitForSelector('.results, .error', { timeout: 60000 });
    const k = await sp.locator('.keyhero .big').innerText().catch(() => '');
    if (/C major/.test(k)) ok('24-bit WAV opens and analyses with the browser decoder refusing it (Safari case): ' + k); else fail('24-bit WAV, decoder refused: key ' + JSON.stringify(k));
  }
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
