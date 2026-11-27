// Analyse one audio file from the command line with the same engine the app uses (needs ffmpeg for decoding).
//   pnpm tsx scripts/analyse-file.ts <file> [--start 0] [--seconds 60] [--windows]
import { execFileSync } from 'node:child_process';
import { analyse } from '../src/analysis/pipeline';
import { extractChromaFeatures } from '../src/analysis/features';
import { extractChromaOwn } from '../src/engine/chroma';
import { windowChromas } from '../src/analysis/chroma';
import { rankKeys, DEFAULT_KEY_OPTIONS } from '../src/analysis/key';
import { NOTE_NAMES, keyName } from '../src/analysis/theory';
import { nodeEssentia } from '../tests/helpers/essentia-node';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && !/^\d/.test(a));
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
if (!file) { console.error('usage: tsx scripts/analyse-file.ts <file> [--start s] [--seconds s] [--windows]'); process.exit(2); }
const SR = 44100, start = Number(opt('--start', '0')), seconds = Math.min(60, Number(opt('--seconds', '60')));
const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(start), '-t', String(seconds), '-i', file, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
const inter = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const left = new Float32Array(inter.length / 2), right = new Float32Array(inter.length / 2);
for (let i = 0; i < left.length; i++) { left[i] = inter[2 * i]; right[i] = inter[2 * i + 1]; }
const E = await nodeEssentia();
const input = { left, right, sampleRate: SR, fileName: file.split('/').pop()!, fileDurationSeconds: left.length / SR + start, fileSampleRate: null, fileChannels: 2, regionStart: start };
const pct = (x: number) => `${Math.round(100 * x)}%`;
for (const chroma of ['essentia', 'own'] as const) {
  const r = analyse(E, input, () => {}, { chroma });
  const k = r.key;
  console.log(`\n=== chroma: ${chroma} ===`);
  console.log(`key      ${k.candidates.slice(0, 4).map((c) => `${c.key} (r ${c.correlation.toFixed(2)})`).join('  |  ')}`);
  console.log(`         exact ${pct(k.confidence)} sure (${k.verdict}), notes ${k.family.keys.join(' / ')} ${pct(k.family.confidence)} sure, windows agree ${k.agreement === null ? 'n/a' : pct(k.agreement)}, tuning ${k.tuningCents?.toFixed(0)} cents`);
  console.log(`tempo    ${r.tempo.bpm ? `${r.tempo.bpm.toFixed(1)} BPM (${pct(r.tempo.confidence)}); half/double ${r.tempo.alternatives.join(' / ')}` : 'none'}${r.tempo.note ? ' - ' + r.tempo.note : ''}`);
  console.log(`levels   ${r.levels.integratedLufs?.toFixed(1)} LUFS, peak ${r.levels.peakDbfs.toFixed(1)} dBFS, centroid ${r.levels.spectralCentroidHz.toFixed(0)} Hz   material ${r.material.type} (${pct(r.material.confidence)})`);
  console.log(`chords   ${r.chords.progression.join(' - ') || 'none'}   (${pct(r.chords.confidence)} of the time)`);
  console.log(`scales   ${r.scales.compatible.slice(0, 5).map((s) => s.name).join(', ')}   out of scale: ${r.outOfScale.notes.map((n) => `${n.note} ${pct(n.share)}`).join(', ') || 'none'}   camelot ${r.paths.camelot}`);
  if (r.warnings.length) console.log(`notes    ${r.warnings.join(' ')}`);
}
if (args.includes('--windows')) {
  for (const [name, f] of [['essentia', extractChromaFeatures(E, left.map((v, i) => (v + right[i]) / 2), SR)], ['own', extractChromaOwn(left.map((v, i) => (v + right[i]) / 2), SR)]] as const) {
    const win = Math.max(1, Math.round(5 / f.frameSeconds)), cs = windowChromas(f.chroma, f.energy, win), bs = windowChromas(f.bass, f.energy, win);
    console.log(`\nbest key per ~5 s window (${name}):`);
    cs.forEach((c, i) => { const r = rankKeys(c, bs[i], DEFAULT_KEY_OPTIONS); const top = Array.from(c).map((v, j) => [v, j] as const).sort((a, b) => b[0] - a[0]).slice(0, 4).map(([, j]) => NOTE_NAMES[j]).join(' '); console.log(`  ${String(start + i * 5).padStart(3)}s  ${keyName(r[0].id).padEnd(10)} (${keyName(r[1].id)})   strongest notes: ${top}`); });
  }
}
