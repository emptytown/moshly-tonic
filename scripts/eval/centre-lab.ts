// Collection vs centre: is the hard part of a key "which notes" or "which note is home"? For every labelled song (scored and
// NOT VERIFIED) prints the best diatonic collection, the engine's key, and three centre cues: the bass pitch class heard longest,
// the chord root held longest, and the root of the final chord; then the mode the centre implies within the collection.
//   tsx scripts/eval/centre-lab.ts --root /folder/with/real/audio
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { OWN_KEY_OPTIONS } from '../../src/mcore/bridges/tonic/analyse';
import { estimateChordsInKey, parseChord } from '../../src/mcore/core/chords';
import { extractChromaOwn } from '../../src/mcore/core/chroma';
import { rankKeys } from '../../src/mcore/core/key';
import { meanChroma } from '../../src/mcore/core/pitch';
import { aboveFloor, NOTE_NAMES } from '../../src/mcore/core/theory';

const root = path.resolve(process.argv[process.argv.indexOf('--root') + 1] ?? '.');
const MODES = ['ionian', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian'], MAJOR = [0, 2, 4, 5, 7, 9, 11];
const rows = fs.readFileSync('scripts/eval/real-labels.csv', 'utf8').split(/\r?\n/).filter((l) => /^(# )?[a-z0-9-]+\.wav,/.test(l)).map((l) => ({ verified: !l.startsWith('#'), f: l.replace(/^# /, '').split(',') }));
const out: string[] = [];
for (const { verified, f: [file, title, keyText, , start] } of rows) {
  const full = path.join(root, file); if (!fs.existsSync(full)) continue;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', start || '0', '-t', '240', '-i', full, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const fe = extractChromaOwn(x, 44100), c = meanChroma(fe.chroma, fe.energy), b = meanChroma(fe.bass, fe.energy), cf = aboveFloor(c);
  // best major collection (12 transpositions of the diatonic set)
  let coll = 0, cov = -1; for (let t = 0; t < 12; t++) { const v = MAJOR.reduce((a, d) => a + cf[(t + d) % 12], 0); if (v > cov) { cov = v; coll = t; } }
  const key = rankKeys(c, b, OWN_KEY_OPTIONS)[0].id;
  const bassTop = b.indexOf(Math.max(...b));
  const spans = estimateChordsInKey(fe.chroma, fe.frameSeconds, key);
  const rootTime = new Array(12).fill(0); for (const s of spans) { const p = parseChord(s.chord); if (p) rootTime[p.root] += s.end - s.start; }
  const chordTop = rootTime.indexOf(Math.max(...rootTime));
  const last = [...spans].reverse().find((s) => parseChord(s.chord) && s.end - s.start >= 1); const lastRoot = last ? parseChord(last.chord)!.root : -1;
  const mode = (centre: number) => { const d = (centre - coll + 12) % 12, i = MAJOR.indexOf(d); return i < 0 ? 'outside' : MODES[i]; };
  out.push(`${verified ? '   ' : 'NV '}${title.slice(0, 30).padEnd(31)} truth ${keyText.padEnd(9)} | notes = ${NOTE_NAMES[coll]} major set (${(100 * cov).toFixed(0)}%) | engine ${NOTE_NAMES[key.tonic]} ${key.mode.padEnd(5)} | bass ${NOTE_NAMES[bassTop].padEnd(2)} (${mode(bassTop)}) | longest chord root ${NOTE_NAMES[chordTop].padEnd(2)} (${mode(chordTop)}) | last chord ${lastRoot < 0 ? '-' : NOTE_NAMES[lastRoot]}`);
}
console.log(out.join('\n'));
