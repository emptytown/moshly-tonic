// A bass played into a phone: single notes B0..A2 (5-string range) with stiff strings, through a phone-like steep low-cut, with noise.
// Scores the note named by the chroma (the strongest pitch class) and the share of chroma energy on phantom notes (not the note played).
//   tsx scripts/eval/phone-bass.ts [--own '{json}']
import { extractChromaOwn } from '../../src/mcore/core/chroma';
import { NOTE_NAMES } from '../../src/mcore/core/theory';
const SR = 44100, opts = JSON.parse(process.argv[process.argv.indexOf('--own') + 1] ?? '{}');
function bassNote(midi: number, hpHz: number, secs: number, B: number) {
  const f0 = 440 * 2 ** ((midi - 69) / 12), x = new Float32Array(SR * secs);
  for (let h = 1; h <= 14; h++) {
    const f = f0 * h * Math.sqrt(1 + B * h * h); if (f > 8000) break;
    const r = f / hpHz, hp2 = (r * r) / Math.sqrt((1 - r * r) ** 2 + 2 * r * r), a = (0.3 / h) * hp2 * hp2;
    for (let i = 0; i < x.length; i++) x[i] += a * Math.sin(2 * Math.PI * f * i / SR) * Math.exp(-i / SR / (1.2 / (1 + 0.1 * h)));
  }
  let s = midi; for (let i = 0; i < x.length; i++) { s = (s * 16807) % 2147483647; x[i] += 0.004 * (s / 2147483647 - 0.5); }
  return x;
}
for (const hp of [80, 150]) {
  let ok = 0, n = 0, phantom = 0, bassOk = 0; const bad: string[] = [];
  for (let m = 23; m <= 45; m++) {
    const f = extractChromaOwn(bassNote(m, hp, 1.2, 4e-4), SR, () => {}, opts);
    const c = f.chroma.reduce((a, v) => a.map((x, k) => x + v[k]), new Array(12).fill(0)), b = f.bass.reduce((a, v) => a.map((x, k) => x + v[k]), new Array(12).fill(0));
    const t = c.reduce((a: number, v: number) => a + v, 0) || 1, best = c.indexOf(Math.max(...c)), bb = b.indexOf(Math.max(...b));
    n++; ok += +(best === m % 12); bassOk += +(bb === m % 12); phantom += 1 - c[m % 12] / t;
    if (best !== m % 12) bad.push(`${NOTE_NAMES[m % 12]}${Math.floor(m / 12) - 1}->${NOTE_NAMES[best]}`);
  }
  console.log(`low-cut ${hp} Hz ${JSON.stringify(opts)}: note right ${ok}/${n}, bass chroma right ${bassOk}/${n}, phantom share ${(100 * phantom / n).toFixed(0)}% ${bad.length ? '| wrong ' + bad.join(' ') : ''}`);
}
