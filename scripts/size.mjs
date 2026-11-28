// Bundle budget check. Initial = what index.html loads before any file is dropped (no WASM, no worker).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dist = path.resolve('dist');
const BUDGET_INITIAL_GZIP = 150 * 1024;
const BUDGET_WASM_GZIP = 0; // no WASM: the analysis is the Tonic Engine (TypeScript)
const gz = (f) => zlib.gzipSync(fs.readFileSync(f), { level: 9 }).length;
const kb = (n) => (n / 1024).toFixed(1) + ' KB';

const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map((m) => m[1]);
const initial = refs.map((r) => ({ file: r, gzip: gz(path.join(dist, r)) }));
const htmlGzip = zlib.gzipSync(html, { level: 9 }).length;
const initialTotal = initial.reduce((a, b) => a + b.gzip, htmlGzip);

const all = fs.readdirSync(path.join(dist, 'assets'));
const wasm = all.filter((f) => f.endsWith('.wasm')).map((f) => ({ file: f, gzip: gz(path.join(dist, 'assets', f)) }));
const worker = all.filter((f) => f.startsWith('analysis.worker')).map((f) => ({ file: f, gzip: gz(path.join(dist, 'assets', f)) }));

console.log('Initial load (gzip):');
console.log(`  index.html            ${kb(htmlGzip)}`);
initial.forEach((i) => console.log(`  ${i.file.padEnd(36)} ${kb(i.gzip)}`));
console.log(`  TOTAL                 ${kb(initialTotal)}  (budget ${kb(BUDGET_INITIAL_GZIP)})`);
console.log('Lazy, loaded on the first dropped file (gzip):');
worker.forEach((i) => console.log(`  ${i.file.padEnd(36)} ${kb(i.gzip)}`));
wasm.forEach((i) => console.log(`  ${i.file.padEnd(36)} ${kb(i.gzip)}  (budget ${kb(BUDGET_WASM_GZIP)})`));

let bad = false;
if (initialTotal > BUDGET_INITIAL_GZIP) { console.error('FAIL: initial bundle over budget'); bad = true; }
if (wasm.length) { console.error('FAIL: a WASM file is in the build; the shipped analysis must be our own TypeScript'); bad = true; }
process.exit(bad ? 1 : 0);
