import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AnalysisResult } from '@emptytown/mcore/music';
import { NOTE_NAMES, type KeyId, type Mode } from '@emptytown/mcore/music';
import { MOODS, explore, relatedKeys, scaleSet, type MoodId } from '../music/explorer';
import { engineText } from '../lib/engineText';
import { t } from '../lib/lang';
import { playProgression, stopAudition } from './audition';
import { GrooveCard } from './GrooveCard';

export function parseKeyName(s: string): KeyId {
  const [note, mode] = s.split(' ');
  return { tonic: Math.max(0, NOTE_NAMES.indexOf(note as (typeof NOTE_NAMES)[number])), mode: (mode === 'minor' ? 'minor' : 'major') as Mode };
}

/** The Complicated look's composition tool: choose a mood, get notes, chords, progressions (with audition), the groove and its delays, and related keys. */
export function Explorer({ r }: { r: AnalysisResult }) {
  const keys = useMemo(() => r.key.set.keys.slice(0, 4).map((name) => ({ name, id: parseKeyName(name) })), [r]);
  const [keyIdx, setKeyIdx] = useState(0);
  const key = keys[Math.min(keyIdx, keys.length - 1)];
  const [moodId, setMoodId] = useState<MoodId>(key.id.mode === 'minor' ? 'melancholic' : 'uplifting');
  const detected = r.tempo.bpm ? Math.round(r.tempo.bpm) : null;
  const [bpm, setBpm] = useState<number>(detected ?? 100);
  /** The BPM field while it is being typed in: "1" on the way to "120" must not be clamped to 30. */
  const [typed, setTyped] = useState<string | null>(null);
  const typeBpm = (v: string) => { setTyped(v); const n = Number(v); if (n >= 30 && n <= 240) setBpm(n); };
  const endTyping = () => { if (typed !== null) { setBpm(Math.max(30, Math.min(240, Number(typed) || 100))); setTyped(null); } };
  const [playing, setPlaying] = useState<{ prog: number; chord: number } | null>(null);
  useEffect(() => { setKeyIdx(0); setBpm(detected ?? 100); stopAudition(); setPlaying(null); }, [r]);
  useEffect(() => () => stopAudition(), []);

  const ex = useMemo(() => explore(key.id, moodId, detected), [key, moodId, detected]);
  const inScale = scaleSet(key.id.tonic, ex.scaleId);
  const rel = relatedKeys(key.id);
  const maxChroma = Math.max(...r.chroma, 1e-9);
  const role = Object.fromEntries(ex.notes.map((n) => [n.pc, n.role]));
  /** One chord or note, tapped to hear it (the same synth as the progressions). */
  const [hearing, setHearing] = useState<string | null>(null);
  const hear = (id: string, pcs: number[], seconds: number) => {
    if (hearing === id) { stopAudition(); return; }
    setPlaying(null); setHearing(id);
    playProgression([{ pcs }], bpm, () => {}, () => setHearing((h) => (h === id ? null : h)), seconds);
  };
  const [allAt, setAllAt] = useState(-1);
  /** Every chord of the scale in turn, one per beat-pair (the same synth). */
  const hearAll = () => {
    if (hearing === 'all') { stopAudition(); return; }
    setPlaying(null); setHearing('all'); setAllAt(0);
    playProgression(ex.chords, bpm, setAllAt, () => { setHearing((h) => (h === 'all' ? null : h)); setAllAt(-1); }, 1.2);
  };
  const play = (pi: number) => {
    if (playing?.prog === pi) { stopAudition(); return; }
    setHearing(null); setPlaying({ prog: pi, chord: 0 });
    playProgression(ex.progressions[pi].chords, bpm, (c) => setPlaying({ prog: pi, chord: c }), () => setPlaying(null));
  };

  return (
    <section class="card explorer" aria-label={t('Explorer')}>
      <div class="row between wrap gap">
        <div><h3>{t('EXPLORER')}</h3><p class="muted">{t('Pick a mood and get notes, chords, progressions and tempo ideas for your key. Conventions, not rules.')}</p></div>
        <div class="row gap center wrap">
          {keys.length > 1 && <div class="seg" role="group" aria-label={t('Home key')}>{keys.map((k, i) => <button key={k.name} aria-pressed={i === keyIdx} onClick={() => { stopAudition(); setKeyIdx(i); }}>{engineText(k.name)}</button>)}</div>}
          <label class="bpm">BPM <input type="number" min={30} max={240} value={typed ?? bpm} onInput={(e) => typeBpm(e.currentTarget.value)} onBlur={endTyping} /></label>
          {detected && <><button class="chip btn-chip" onClick={() => { setTyped(null); setBpm(Math.max(30, Math.round(bpm / 2))); }}>½×</button><button class="chip btn-chip" onClick={() => { setTyped(null); setBpm(Math.min(240, bpm * 2)); }}>2×</button></>}
        </div>
      </div>

      <div class="piano" role="img" aria-label={t('Notes of {scale} against the notes heard in your audio', { scale: ex.scaleLabel })}>
        {NOTE_NAMES.map((n, pc) => (
          <div key={n} class={`pc ${inScale.has(pc) ? 'in' : 'out'} ${role[pc] ?? ''}`} title={inScale.has(pc) ? t('{note}: in {scale}', { note: n, scale: ex.scaleLabel }) : t('{note}: outside {scale}', { note: n, scale: ex.scaleLabel })}>
            <i style={{ height: `${Math.max(3, (r.chroma[pc] / maxChroma) * 100)}%` }} /><b>{n}</b>
          </div>
        ))}
      </div>
      <p class="muted piano-note">{t('Bars: how much of each note your audio contains. Lit keys: the notes of {scale}.', { scale: ex.scaleLabel })}</p>

      <div class="moods" role="group" aria-label={t('Mood')}>
        {MOODS.map((m) => <button key={m.id} class={m.id === moodId ? 'on' : ''} aria-pressed={m.id === moodId} onClick={() => { stopAudition(); setMoodId(m.id); }}>{m.label}</button>)}
      </div>
      <p class="muted">{ex.mood.blurb}</p>

      <div class="card inner scale-card">
        <h3>{t('SCALE · {scale}', { scale: ex.scaleLabel.toUpperCase() })}</h3>
        <p class="muted">{ex.why} {t('Tap a note or a chord to hear it.')}</p>

        <div class="sub-head">
          <span>{t('Notes')}</span>
          <span class="legend"><span><i class="sw tonic" />{t('home')}</span><span><i class="sw colour" />{t('colour')}</span><span><i class="sw stable" />{t('chord tone')}</span></span>
        </div>
        <div class="tiles" style={{ '--n': ex.notes.length + 1 }}>
          {[...ex.notes, { ...ex.notes[0], degree: '8', octave: true }].map((n) => {
            const id = `n${n.pc}${'octave' in n ? 'o' : ''}`;
            return (
              <button key={id} class={`tile-note ${n.role}${hearing === id ? ' now' : ''}`} onClick={() => hear(id, ['octave' in n ? n.pc + 12 : n.pc], 1)}
                title={n.role === 'tonic' ? t('Home note') : n.role === 'stable' ? t('Stable chord tone: safe to land on') : n.role === 'colour' ? t('The note that gives this mode its colour') : t('Passing note')} aria-label={t('Play {note}, degree {degree}', { note: n.name, degree: n.degree })}>
                <small>{n.degree}</small><b>{n.name}</b>
              </button>
            );
          })}
        </div>

        {ex.chords.length > 0 && <>
          <div class="sub-head"><span>{t('Chords')}</span></div>
          <div class="tiles" style={{ '--n': ex.chords.length + 1 }}>
            {ex.chords.map((c, ci) => (
              <button key={c.numeral} class={`tile-chord${hearing === `c${c.numeral}` || (hearing === 'all' && allAt === ci) ? ' now' : ''}`} onClick={() => hear(`c${c.numeral}`, c.pcs, 1.8)} aria-label={t('Play {name}, {numeral}', { name: c.name, numeral: c.numeral })}>
                <small>{c.numeral}</small><b>{c.name}</b>
              </button>
            ))}
            <button class={`tile-chord all${hearing === 'all' ? ' now' : ''}`} onClick={hearAll} aria-label={hearing === 'all' ? t('Stop') : t('Play every chord of the scale')}>
              <small>{hearing === 'all' ? t('stop') : t('all')}</small><b>{hearing === 'all' ? '■' : '▶'}</b>
            </button>
          </div>
        </>}

        {ex.alsoTry.length > 0 && <>
          <div class="sub-head"><span>{t('Also try')}</span></div>
          <div class="also">{ex.alsoTry.map((a) => <span key={a.label} class="also-item">{a.label}</span>)}</div>
        </>}
      </div>

      <GrooveCard r={r} />

      <details class="collapse" open>
      <summary><h3>{t('PROGRESSIONS TO TRY')}</h3><span class="muted">{t('tap to hear')}</span></summary>
      <div class="progs">
        {ex.progressions.map((p, pi) => (
          <div key={p.name} class={`prog ${playing?.prog === pi ? 'playing' : ''}`}>
            <div class="row between"><b>{p.name}</b><button class="btn sm" onClick={() => play(pi)} aria-label={`${playing?.prog === pi ? t('Stop') : t('Play')} ${p.name}`}>{playing?.prog === pi ? t('■ Stop') : t('▶ Play')}</button></div>
            <div class="chips">{p.chords.map((c, ci) => <span key={ci} class={`chip chord ${playing?.prog === pi && playing.chord === ci ? 'now' : ''}`}>{c.name}</span>)}</div>
            <div class="muted mono">{p.numerals}</div>
            <p class="muted">{p.why}</p>
          </div>
        ))}
      </div>

      </details>

      <details class="collapse" open>
      <summary><h3>{t('RELATED KEYS')}</h3><span class="muted">Camelot {rel.camelot}</span></summary>
      <div class="list">
        <div><b>Camelot</b><span class="chip accent">{rel.camelot}</span>{rel.compatible.map((c) => <span class="chip" key={c.code} title={c.why}>{c.code} · {c.name}</span>)}</div>
        <div><b>{t('Related keys')}</b><span class="chip">{t('relative {key}', { key: rel.relative })}</span><span class="chip">{t('parallel {key}', { key: rel.parallel })}</span></div>
      </div>
      </details>
    </section>
  );
}
