/** Plays a chord progression with a small Web Audio synth, one chord per bar, so a suggestion can be heard before it is used. */
let ctx: AudioContext | null = null;
let stopCurrent: (() => void) | null = null;

export function stopAudition() { stopCurrent?.(); stopCurrent = null; }

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Voicing: the root in the octave from C3 (from C4 when given as 12 or more), every other tone above it in ascending order. */
export function voice(pcs: number[]): number[] {
  const out: number[] = [];
  let m = 48 + (pcs[0] >= 12 ? 12 : 0) + ((pcs[0] % 12) + 12) % 12; // a first value of 12 or more is the octave above
  out.push(m);
  for (const pc of pcs.slice(1)) { do m++; while (((m % 12) + 12) % 12 !== pc % 12); out.push(m); }
  return out;
}

/** `barSeconds` overrides the bar length (a single chord tapped to hear it rings for a fixed time, whatever the tempo). */
export function playProgression(chords: { pcs: number[] }[], bpm: number, onChord: (i: number) => void, onEnd: () => void, barSeconds?: number) {
  stopAudition();
  ctx ??= new AudioContext();
  const a = ctx; void a.resume();
  const bar = barSeconds ?? (60 / Math.max(30, Math.min(240, bpm))) * 4, t0 = a.currentTime + 0.06;
  const nodes: OscillatorNode[] = [], timers: number[] = [];
  chords.forEach((c, i) => {
    const start = t0 + i * bar, notes = voice(c.pcs), peak = 0.16 / Math.sqrt(notes.length + 1);
    const g = a.createGain(); g.connect(a.destination);
    g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(peak, start + 0.03); g.gain.setValueAtTime(peak, start + bar * 0.85); g.gain.linearRampToValueAtTime(0, start + bar * 0.98);
    [[notes[0] - 12, 'sine'] as const, ...notes.map((n) => [n, 'triangle'] as const)].forEach(([n, type]) => {
      const o = a.createOscillator(); o.type = type; o.frequency.value = hz(n); o.connect(g); o.start(start); o.stop(start + bar); nodes.push(o);
    });
    timers.push(window.setTimeout(() => onChord(i), Math.max(0, (start - a.currentTime) * 1000)));
  });
  const done = () => { timers.forEach((t) => clearTimeout(t)); nodes.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } }); stopCurrent = null; onEnd(); };
  timers.push(window.setTimeout(done, (t0 + chords.length * bar - a.currentTime) * 1000 + 80));
  stopCurrent = done;
}
