import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AnalysisResult } from '@emptytown/mcore/music';
import { NOTE_NAMES, type KeyId, type Mode } from '@emptytown/mcore/music';
import { MOODS, explore, relatedKeys, scaleSet, tempoToolbox, type MoodId } from '../music/explorer';
import { playProgression, stopAudition } from './audition';

export function parseKeyName(s: string): KeyId {
  const [note, mode] = s.split(' ');
  return { tonic: Math.max(0, NOTE_NAMES.indexOf(note as (typeof NOTE_NAMES)[number])), mode: (mode === 'minor' ? 'minor' : 'major') as Mode };
}
const fmtSec = (s: number) => (s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)}:${(s % 60).toFixed(0).padStart(2, '0')}`);

/** The Complicated look's composition tool: choose a mood, get notes, chords, progressions (with audition), tempo ideas and related keys. */
export function Explorer({ r }: { r: AnalysisResult }) {
  const keys = useMemo(() => r.key.set.keys.slice(0, 4).map((name) => ({ name, id: parseKeyName(name) })), [r]);
  const [keyIdx, setKeyIdx] = useState(0);
  const key = keys[Math.min(keyIdx, keys.length - 1)];
  const [moodId, setMoodId] = useState<MoodId>(key.id.mode === 'minor' ? 'melancholic' : 'uplifting');
  const detected = r.tempo.bpm ? Math.round(r.tempo.bpm) : null;
  const [bpm, setBpm] = useState<number>(detected ?? 100);
  const [playing, setPlaying] = useState<{ prog: number; chord: number } | null>(null);
  useEffect(() => { setKeyIdx(0); setBpm(detected ?? 100); stopAudition(); setPlaying(null); }, [r]);
  useEffect(() => () => stopAudition(), []);

  const ex = useMemo(() => explore(key.id, moodId, detected), [key, moodId, detected]);
  const inScale = scaleSet(key.id.tonic, ex.scaleId);
  const toolbox = tempoToolbox(bpm), rel = relatedKeys(key.id);
  const maxChroma = Math.max(...r.chroma, 1e-9);
  const role = Object.fromEntries(ex.notes.map((n) => [n.pc, n.role]));
  const play = (pi: number) => {
    if (playing?.prog === pi) { stopAudition(); return; }
    setPlaying({ prog: pi, chord: 0 });
    playProgression(ex.progressions[pi].chords, bpm, (c) => setPlaying({ prog: pi, chord: c }), () => setPlaying(null));
  };

  return (
    <section class="card explorer" aria-label="Explorer">
      <div class="row between wrap gap">
        <div><h3>EXPLORER</h3><p class="muted">Pick a mood and get notes, chords, progressions and tempo ideas for your key. Conventions, not rules.</p></div>
        <div class="row gap center wrap">
          {keys.length > 1 && <div class="seg" role="group" aria-label="Home key">{keys.map((k, i) => <button key={k.name} aria-pressed={i === keyIdx} onClick={() => { stopAudition(); setKeyIdx(i); }}>{k.name}</button>)}</div>}
          <label class="bpm">BPM <input type="number" min={30} max={240} value={bpm} onInput={(e) => setBpm(Math.max(30, Math.min(240, Number(e.currentTarget.value) || 100)))} /></label>
          {detected && <><button class="chip btn-chip" onClick={() => setBpm(Math.max(30, Math.round(bpm / 2)))}>½×</button><button class="chip btn-chip" onClick={() => setBpm(Math.min(240, bpm * 2))}>2×</button></>}
        </div>
      </div>

      <div class="piano" role="img" aria-label={`Notes of ${ex.scaleLabel} against the notes heard in your audio`}>
        {NOTE_NAMES.map((n, pc) => (
          <div key={n} class={`pc ${inScale.has(pc) ? 'in' : 'out'} ${role[pc] ?? ''}`} title={inScale.has(pc) ? `${n}: in ${ex.scaleLabel}` : `${n}: outside ${ex.scaleLabel}`}>
            <i style={{ height: `${Math.max(3, (r.chroma[pc] / maxChroma) * 100)}%` }} /><b>{n}</b>
          </div>
        ))}
      </div>
      <p class="muted piano-note">Bars: how much of each note your audio contains. Lit keys: the notes of {ex.scaleLabel}.</p>

      <div class="moods" role="group" aria-label="Mood">
        {MOODS.map((m) => <button key={m.id} class={m.id === moodId ? 'on' : ''} aria-pressed={m.id === moodId} onClick={() => { stopAudition(); setMoodId(m.id); }}>{m.label}</button>)}
      </div>
      <p class="muted">{ex.mood.blurb}</p>

      <div class="cols">
        <div class="card inner">
          <h3>SCALE · {ex.scaleLabel.toUpperCase()}</h3>
          <p class="muted">{ex.why}</p>
          <div class="chips">{ex.notes.map((n) => <span key={n.pc} class={`chip note ${n.role}`} title={n.role === 'tonic' ? 'Home note' : n.role === 'stable' ? 'Stable chord tone: safe to land on' : n.role === 'colour' ? 'The note that gives this mode its colour' : 'Passing note'}>{n.name}<small>{n.degree}</small></span>)}</div>
          <p class="muted">Also try: {ex.alsoTry.map((a) => a.label).join(' · ')}</p>
          {ex.chords.length > 0 && <div class="chips">{ex.chords.map((c) => <span key={c.numeral} class="chip"><b>{c.name}</b><small>{c.numeral}</small></span>)}</div>}
        </div>

        <details class="card inner collapse" open>
          <summary><h3>TEMPO · {bpm} BPM</h3></summary>
          <p class="muted">{ex.mood.label} usually sits at {ex.bpm.min}-{ex.bpm.max} BPM. {ex.bpm.note}</p>
          {ex.bpm.verdict && <p class="family">{ex.bpm.verdict}</p>}
          <div class="chips">{toolbox.loops.map((l) => <span key={l.bars} class="chip">{l.bars} bar{l.bars > 1 ? 's' : ''} <b>{fmtSec(l.seconds)}</b></span>)}</div>
          <div class="chips">{toolbox.delays.map((d) => <span key={d.label} class="chip">delay {d.label} <b>{d.ms} ms</b></span>)}</div>
          <p class="muted">Half time {toolbox.half.toFixed(0)} · double time {toolbox.double.toFixed(0)} BPM</p>
        </details>
      </div>

      <details class="collapse" open>
      <summary><h3>PROGRESSIONS TO TRY</h3><span class="muted">tap to hear</span></summary>
      <div class="progs">
        {ex.progressions.map((p, pi) => (
          <div key={p.name} class={`prog ${playing?.prog === pi ? 'playing' : ''}`}>
            <div class="row between"><b>{p.name}</b><button class="btn sm" onClick={() => play(pi)} aria-label={`${playing?.prog === pi ? 'Stop' : 'Play'} ${p.name}`}>{playing?.prog === pi ? '■ Stop' : '▶ Play'}</button></div>
            <div class="chips">{p.chords.map((c, ci) => <span key={ci} class={`chip chord ${playing?.prog === pi && playing.chord === ci ? 'now' : ''}`}>{c.name}</span>)}</div>
            <div class="muted mono">{p.numerals}</div>
            <p class="muted">{p.why}</p>
          </div>
        ))}
      </div>

      </details>

      <details class="collapse" open>
      <summary><h3>RELATED KEYS</h3><span class="muted">Camelot {rel.camelot}</span></summary>
      <div class="list">
        <div><b>Camelot</b><span class="chip accent">{rel.camelot}</span>{rel.compatible.map((c) => <span class="chip" key={c.code} title={c.why}>{c.code} · {c.name}</span>)}</div>
        <div><b>Related keys</b><span class="chip">relative {rel.relative}</span><span class="chip">parallel {rel.parallel}</span></div>
      </div>
      </details>
    </section>
  );
}
