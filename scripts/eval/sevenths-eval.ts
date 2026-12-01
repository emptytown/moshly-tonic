// Chord quality with sevenths on the jazz/classical corpus, frame by frame (MIREX-style): majmin (root + major/minor) and sevenths
// (root + maj, min, 7, maj7, m7). Bars with chords outside that vocabulary (m7b5, dim7, sus) are skipped.
//   tsx scripts/eval/sevenths-eval.ts [--grid]
import { addSevenths, estimateChordsInKey, parseChord, type ChordSpan } from '../../src/mcore/core/chords';
import { extractChromaOwn } from '../../src/mcore/core/chroma';
import { SR } from './synth';
import { PROGS, barSecondsOf, clip, type Q } from './synth-jazz';

const QMAP: Partial<Record<Q, { minor: boolean; seventh: string | null }>> = { maj: { minor: false, seventh: null }, min: { minor: true, seventh: null }, maj7: { minor: false, seventh: 'maj7' }, m7: { minor: true, seventh: 'm7' }, '7': { minor: false, seventh: '7' } };
const items = PROGS.flatMap((p, pi) => Array.from({ length: 12 }, (_, tonic) => tonic).filter((t) => (t + pi) % 3 === 0).map((tonic) => {
  const seed = 9000 + tonic * 17 + pi;
  const x = clip(p, tonic, seed, 16, 0), f = extractChromaOwn(x, SR);
  return { p, tonic, bar: barSecondsOf(seed), f, triads: estimateChordsInKey(f.chroma, f.frameSeconds, { tonic, mode: p.mode }) };
}));
function score(withSevenths: (s: ChordSpan[], it: (typeof items)[number]) => ChordSpan[]) {
  let n = 0, majmin = 0, sev = 0; const conf: Record<string, number> = {};
  for (const it of items) {
    const spans = withSevenths(it.triads, it);
    for (let t = 0.25; t < 16 - it.bar; t += 0.25) {
      const [off, q] = it.p.bars[Math.floor(t / it.bar) % it.p.bars.length], truth = QMAP[q];
      if (!truth) continue;
      const span = spans.find((s) => t >= s.start && t < s.end), g = span ? parseChord(span.chord) : null;
      n++;
      const rootOk = !!g && g.root === (it.tonic + off) % 12 && g.minor === truth.minor;
      majmin += +rootOk; sev += +(rootOk && (g!.seventh ?? null) === truth.seventh);
      const k = `${q}->${g ? (g.seventh ?? (g.minor ? 'min' : 'maj')) : 'N'}`; conf[k] = (conf[k] ?? 0) + 1;
    }
  }
  return { n, majmin: majmin / n, sev: sev / n, conf };
}
const base = score((s) => s);
console.log(`triads only:   majmin ${(100 * base.majmin).toFixed(1)}%   sevenths ${(100 * base.sev).toFixed(1)}%   (${base.n} frames)`);
const grid = process.argv.includes('--grid') ? [0.1, 0.15, 0.2, 0.25, 0.3].flatMap((a) => [1.0, 1.1, 1.3].map((b) => [a, b])) : [[0.45, 1.3]];
for (const [minRatio, overOther] of grid) {
  const r = score((s, it) => addSevenths(s, it.f.chroma, it.f.frameSeconds, { minRatio, overOther }));
  console.log(`sevenths ${minRatio}/${overOther}: majmin ${(100 * r.majmin).toFixed(1)}%   sevenths ${(100 * r.sev).toFixed(1)}%`);
  if (grid.length === 1) console.log('  truth->found:', Object.entries(r.conf).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${v}`).join(', '));
}
