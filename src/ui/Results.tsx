import type { AnalysisResult } from '@emptytown/mcore/music';
import { NOTE_NAMES, SCALES, camelotCode, scaleById, scalePitchClasses } from '@emptytown/mcore/music';
import { useEffect, useState } from 'preact/hooks';
import { parseKeyName } from './Explorer';
import { parseChord } from '@emptytown/mcore/music';
import { fmtTime } from '../state/slots';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (x: number | null, unit: string, d = 1) => (x === null || !Number.isFinite(x) ? '—' : `${x.toFixed(d)} ${unit}`);

export function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The distinct notes of the line, in order of first appearance, with their median frequency and cents. */
function summariseNotes(ns: NonNullable<AnalysisResult['notes']>) {
  const by = new Map<string, { note: string; hz: number; cents: number; count: number }>();
  for (const n of ns) { const b = by.get(n.note); if (b) b.count++; else by.set(n.note, { note: n.note, hz: n.hz, cents: n.cents, count: 1 }); }
  return [...by.values()].slice(0, 24);
}

const ROMAN = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII'];
/** Roman numeral of a chord against the key's tonic: upper case for major, lower for minor. */
function numeral(chord: string, tonic: number): string {
  const c = parseChord(chord); if (!c) return '';
  const r = ROMAN[(c.root - tonic + 12) % 12];
  return c.minor ? r.replace(/[IV]+/, (m) => m.toLowerCase()) : r;
}

/** Merged chord timeline: neighbouring spans with the same chord joined, N dropped. */
function timeline(spans: AnalysisResult['chords']['spans']) {
  const out: { chord: string; dur: number }[] = [];
  for (const s of spans) { if (s.chord === 'N') continue; const last = out[out.length - 1]; if (last && last.chord === s.chord) last.dur += s.end - s.start; else out.push({ chord: s.chord, dur: s.end - s.start }); }
  return out.filter((x) => x.dur >= 0.5).slice(0, 12);
}

/** A card of the Complicated results shown in Simplified: title readable, content blurred; tap = onLocked (popup or switch). */
function Locked({ simple, onLocked, title, children }: { simple: boolean; onLocked?: () => void; title: string; children: preact.ComponentChildren }) {
  if (!simple) return <>{children}</>;
  return (
    <div class="locked-card" role="button" tabIndex={0} aria-label={`${title}: part of the Complicated look`} onClick={onLocked} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onLocked?.(); } }}>
      <div class="blurred" aria-hidden="true">{children}</div>
    </div>
  );
}

/** The key the report shows: the one the user picked among the suggestions, else the detected one. */
export function shownKey(r: AnalysisResult, picked?: string | null) {
  const detected = r.key.candidates[0];
  if (!picked || picked === detected.key) return { ...detected, picked: false };
  const c = r.key.candidates.find((x) => x.key === picked);
  return { ...(c ?? { key: picked, ...parseKeyName(picked) }), picked: true };
}

export function Results({ label, r, simple = false, onLocked, tabs, picked, onPick }: {
  label: string; r: AnalysisResult; simple?: boolean; onLocked?: () => void; tabs?: preact.ComponentChildren;
  /** The key the user switched to (one of the suggestions), or null for the detected key. */
  picked?: string | null;
  /** Switch the key, after the user confirms; null goes back to the detected key. Without it the suggestions are not buttons. */
  onPick?: (key: string | null) => void;
}) {
  const detected = r.key.candidates[0];
  const top = shownKey(r, picked);
  const ambiguous = r.key.verdict === 'ambiguous';
  const base = r.file.name.replace(/\.[^.]+$/, '');
  /** Suggestion waiting for the user's confirmation. */
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => setAsking(null), [r, picked]);
  const others = (top.picked ? [detected.key, ...r.key.set.keys] : r.key.set.keys).filter((k, i, a) => k !== top.key && a.indexOf(k) === i).slice(0, 3);
  const relation = (k: string) => k === detected.key && top.picked ? ' · detected' : r.key.candidates.find((c) => c.key === k)?.relationToTop === 'relative' ? ' · relative' : '';
  const scale = top.picked ? undefined : r.scales.compatible[0];
  const scaleDef = scale ? SCALES.find((s) => s.id === scale.id)! : scaleById(top.mode === 'major' ? 'major' : 'natural-minor');
  const inScale = new Set(scalePitchClasses(top.tonic, scaleDef));
  const maxC = Math.max(...r.chroma, 1e-9);
  const tl = timeline(r.chords.spans);
  const notes = r.notes ? summariseNotes(r.notes) : [];
  return (
    <section class="results v2r" aria-label={`Results for ${label}`}>
      <div class="res-head">
        <div>
          <h2>{label}</h2>
          <span class="muted">{label === 'Excluded' ? 'Outside the slots, joined' : `${fmtTime(r.region.start)} – ${fmtTime(r.region.end)}`} · {r.region.seconds.toFixed(1)} s · Analysed in {(r.analysisMs / 1000).toFixed(1)} s, on this device</span>
        </div>
        <button class="chip btn-chip" onClick={() => download(`${base}-${label.toLowerCase().replace(/\W+/g, '-')}.tonic.json`, r)} aria-label="Export JSON">Export</button>
      </div>
      {tabs}

      {r.warnings.length > 0 && <ul class="warn">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}

      <div class="keyhero">
        <small>KEY</small>
        <div class="big">{top.key}</div>
        {top.picked
          ? <span class="sure picked" title="You switched the key. Tonic detected another one."><i />Your pick · detected {detected.key}, {pct(r.key.confidence)} sure</span>
          : <span class={`sure ${ambiguous ? 'amb' : 'clear'}`} title="Estimated chance that this key is exactly right, calibrated on test audio."><i />{ambiguous ? 'Ambiguous' : 'Clear'} · {pct(r.key.confidence)} sure</span>}
        {others.length > 0 && <div class="also"><span class="muted">{top.picked ? 'Other options' : 'Could also be'}</span>{others.map((k) => onPick
          ? <button type="button" class={`chip btn-chip key-alt${asking === k ? ' on' : ''}`} key={k} aria-pressed={asking === k} aria-label={`Switch the key to ${k}`} onClick={() => setAsking(asking === k ? null : k)}>{k}{relation(k)}</button>
          : <span class="chip" key={k}>{k}{relation(k)}</span>)}</div>}
        {asking && onPick && <div class="key-confirm" role="alertdialog" aria-label={`Switch the key to ${asking}?`}>
          <p>Switch the key to <b>{asking}</b>? The notes, chords and Explorer will follow it. {asking === detected.key ? 'This is the key Tonic detected.' : `Tonic still detected ${detected.key}; you can switch back any time.`}</p>
          <div class="row gap">
            <button type="button" class="btn primary sm" onClick={() => { onPick(asking === detected.key ? null : asking); setAsking(null); }}>Switch to {asking}</button>
            <button type="button" class="btn sm" onClick={() => setAsking(null)}>Cancel</button>
          </div>
        </div>}
        {r.key.function && !top.picked && <p class="muted">The chords point to {top.key}; the notes alone would say {r.key.function.notesPrefer}.</p>}
        <span class="muted">{scale ? scale.name : `${NOTE_NAMES[top.tonic]} ${scaleDef.name}`} · Camelot {top.picked ? camelotCode(top) : r.paths.camelot}</span>
      </div>

      <div class="tiles">
        <div class="tile"><small>BPM</small><b>{r.tempo.bpm ? r.tempo.bpm.toFixed(1) : '—'}</b><span class="muted">{r.tempo.bpm ? `or ${r.tempo.alternatives[0]} half-time` : r.tempo.note ?? ''}</span></div>
        <div class="tile"><small>LOUDNESS</small><b>{num(r.levels.integratedLufs, '', 1).trim()}</b><span class="muted">LUFS · {r.levels.truePeakDbtp !== undefined ? `true peak ${num(r.levels.truePeakDbtp, 'dBTP')}` : `peak ${num(r.levels.peakDbfs, 'dBFS')}`}</span></div>
        <div class="tile"><small>TUNING</small><b>{r.key.tuningCents === null ? '—' : `${r.key.tuningCents >= 0 ? '+' : ''}${r.key.tuningCents.toFixed(0)} ¢`}</b><span class="muted">from A = 440 Hz</span></div>
        <div class="tile"><small>MATERIAL</small><b class="cap">{r.material.type}</b><span class="muted">{pct(r.material.confidence)} · {r.material.reason}</span></div>
      </div>

      <div class="card notes-card">
        <div class="row between"><h3>Notes in the audio</h3><span class="muted">lit = in {NOTE_NAMES[top.tonic]} {scaleDef.name.replace(/ \(.*\)/, '')}</span></div>
        <div class="led" role="img" aria-label={`How much of each note was heard; the notes of ${top.key} are lit`}>
          {NOTE_NAMES.map((n, pc) => {
            const lv = Math.max(1, Math.round((r.chroma[pc] / maxC) * 6));
            return (
              <div key={n} class={`lk ${pc === top.tonic ? 'tonic' : inScale.has(pc) ? 'in' : 'out'}`}>
                <div class="segs">{[6, 5, 4, 3, 2, 1].map((j) => <i key={j} class={`${j <= lv ? 'on' : ''} ${j >= 5 ? 'hot' : ''}`} />)}</div>
                <b>{n}</b>
              </div>
            );
          })}
        </div>
      </div>


      {notes.length > 0 && <Locked simple={simple} onLocked={onLocked} title="Notes played">
        <div class="card">
          <div class="row between"><h3>Notes played</h3><span class="muted">lowest clear line · Hz</span></div>
          <div class="chips">{notes.map((n) => <span class="chip" key={n.note} title={`${n.count}× · ${n.cents >= 0 ? '+' : ''}${n.cents} cents from A = 440`}><b>{n.note}</b>&nbsp;<span class="muted">{n.hz.toFixed(1)} Hz {n.cents >= 0 ? '+' : ''}{n.cents}¢</span></span>)}</div>
        </div>
      </Locked>}
      <Locked simple={simple} onLocked={onLocked} title="Chords">
      <div class="card">
        <div class="row between"><h3>Chords</h3><span class="muted">{pct(r.chords.confidence)} of the time</span></div>
        {tl.length ? (
          <div class="ctl">{tl.map((c, i) => <div key={i} class={`cb ${parseChord(c.chord)?.root === top.tonic ? 'home' : ''}`} style={{ flexGrow: c.dur }}><b>{c.chord}</b><small>{numeral(c.chord, top.tonic)}</small></div>)}</div>
        ) : <span class="muted">No chords detected.</span>}
      </div>
      </Locked>

      {!simple && <details class="more">
        <summary>More details</summary>
        <div class="card list">
          <div><b>Key candidates</b>{r.key.candidates.map((c) => <span class="chip" key={c.key}>{c.key} · r {c.correlation.toFixed(2)}{c.relationToTop !== 'same' && c.relationToTop !== 'other' ? ` · ${c.relationToTop}` : ''}</span>)}</div>
          <div><b>Prediction set ({pct(r.key.set.level)})</b>{r.key.set.keys.map((k) => <span class="chip" key={k}>{k}</span>)}</div>
          <div><b>Compatible scales</b>{r.scales.compatible.length ? r.scales.compatible.map((s) => <span class="chip" key={s.id} title={`${pct(s.coverage)} of the detected notes`}>{s.name}</span>) : <span class="muted"> none</span>}</div>
          <div><b>Notes outside {r.outOfScale.scale}</b>{r.outOfScale.notes.length ? r.outOfScale.notes.map((n) => <span class="chip warn" key={n.note}>{n.note} {pct(n.share)}</span>) : <span class="muted"> none above 5%</span>}</div>
          <div><b>Camelot</b><span class="chip accent">{r.paths.camelot}</span>{r.paths.compatible.map((c) => <span class="chip" key={c.code} title={c.why}>{c.code} · {c.key}</span>)}</div>
          <div><b>Transpose</b>{r.paths.transpositions.filter((t) => t.mixesWithOriginal).map((t) => <span class="chip" key={t.semitones}>{t.semitones > 0 ? '+' : ''}{t.semitones} → {t.key} ({t.camelot})</span>)}</div>
          {r.levels.truePeakDbtp !== undefined && <div><b>Loudness (EBU R128)</b><span class="chip">integrated {num(r.levels.integratedLufs, 'LUFS')}</span><span class="chip" title="Loudest 3 s">short-term max {num(r.levels.shortTermMaxLufs ?? null, 'LUFS')}</span><span class="chip" title="Loudest 400 ms">momentary max {num(r.levels.momentaryMaxLufs ?? null, 'LUFS')}</span><span class="chip" title="Loudness range: spread of the short-term loudness, 10th to 95th percentile">LRA {num(r.levels.loudnessRangeLu ?? null, 'LU')}</span><span class={`chip${r.levels.truePeakDbtp > -1 ? ' warn' : ''}`} title="Peak between samples (4× oversampled). Above -1 dBTP it may clip after encoding.">true peak {num(r.levels.truePeakDbtp, 'dBTP')}</span><span class="chip">sample peak {num(r.levels.peakDbfs, 'dBFS')}</span></div>}
          <div><b>File</b><span class="chip">{r.file.name}</span><span class="chip">{r.file.sampleRate ? `${(r.file.sampleRate / 1000).toFixed(1)} kHz` : 'rate n/a'}</span><span class="chip">RMS {num(r.levels.rmsDbfs, 'dB')}</span><span class="chip">centroid {(r.levels.spectralCentroidHz / 1000).toFixed(2)} kHz</span></div>
        </div>
        <div class="goals">{r.scales.byGoal.map((g) => <div class="card goal" key={g.goal}><small>{g.goal.toUpperCase()}</small><b>{g.scale}</b><p>{g.why}</p></div>)}</div>
        <p class="muted">{r.scales.disclaimer}</p>
      </details>}
    </section>
  );
}
