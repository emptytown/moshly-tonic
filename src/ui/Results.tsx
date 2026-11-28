import type { AnalysisResult } from '../analysis/types';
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

export function Results({ label, r }: { label: string; r: AnalysisResult }) {
  const top = r.key.candidates[0];
  const ambiguous = r.key.verdict === 'ambiguous';
  const base = r.file.name.replace(/\.[^.]+$/, '');
  return (
    <section class="results" aria-label={`Results for ${label}`}>
      <div class="row between wrap gap">
        <div>
          <h2>{label}</h2>
          <div class="chips">
            <span class="chip accent">{fmtTime(r.region.start)} – {fmtTime(r.region.end)} · {r.region.seconds.toFixed(1)} s</span>
            <span class="chip">Analysed in {(r.analysisMs / 1000).toFixed(1)} s, on this device</span>
          </div>
        </div>
        <button class="btn primary" onClick={() => download(`${base}-${label.toLowerCase().replace(/\W+/g, '-')}.tonic.json`, r)}>Export JSON</button>
      </div>

      {r.warnings.length > 0 && <ul class="warn">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}

      <div class="cols">
        <div class="card">
          <div class="row between"><h3>KEY</h3><span class={`badge ${ambiguous ? 'warning' : 'success'}`} title="Estimated chance that the top key is exactly right. Calibrated on synthetic test audio.">{ambiguous ? 'Ambiguous' : 'Clear'} · {pct(r.key.confidence)} sure</span></div>
          <div class="big">{top.key}<small>score {top.score.toFixed(2)}</small></div>
          <p class="family" title="The winner and its relative key use exactly the same notes. Telling them apart depends on which chord feels like home.">
            Same notes: <b>{r.key.family.keys[0]}</b> / <b>{r.key.family.keys[1]}</b> · <b>{pct(r.key.family.confidence)}</b> sure
          </p>
          <p class="family" title="A conformal prediction set: it holds the true key with the stated probability if your music resembles the synthetic audio it was calibrated on. Real-music coverage still needs checking.">
            {r.key.set.keys.length === 1 ? <>Decisive: <b>{r.key.set.keys[0]}</b></> : <>{pct(r.key.set.level)} sure it is one of: <b>{r.key.set.keys.slice(0, 4).join(', ')}{r.key.set.keys.length > 4 ? ' …' : ''}</b></>}
          </p>
          {ambiguous && <p class="muted">{r.key.family.confidence >= 0.8 ? 'The notes are clear, but which of the two is home is a close call.' : 'The top candidates are too close to call. Treat this as a short list, not a verdict.'}</p>}
          <ol class="cands">
            {r.key.candidates.map((c) => (
              <li key={c.key}>
                <span class="k">{c.key}</span>
                <span class="bar"><i style={{ width: `${Math.max(4, Math.min(100, c.correlation * 100))}%` }} /></span>
                <span class="n">r {c.correlation.toFixed(2)}</span>
                {c.relationToTop !== 'same' && c.relationToTop !== 'other' && <span class="chip">{c.relationToTop}</span>}
              </li>
            ))}
          </ol>
        </div>

        <div class="card">
          <h3>SAMPLE ID CARD</h3>
          <dl class="stats">
            <div><dt>Type</dt><dd>{r.material.type} · {pct(r.material.confidence)}</dd></div>
            <div><dt>BPM</dt><dd>{r.tempo.bpm ? `${r.tempo.bpm.toFixed(1)} · ${pct(r.tempo.confidence)}` : '—'}</dd></div>
            <div><dt>File</dt><dd class="clip" title={r.file.name}>{r.file.name}</dd></div>
            <div><dt>Duration</dt><dd>{fmtTime(r.file.durationSeconds)}</dd></div>
            <div><dt>Sample rate</dt><dd>{r.file.sampleRate ? `${(r.file.sampleRate / 1000).toFixed(1)} kHz` : 'n/a'} · {r.file.channels === 1 ? 'mono' : r.file.channels === 2 ? 'stereo' : `${r.file.channels} ch`}</dd></div>
            <div><dt>LUFS (integrated)</dt><dd>{num(r.levels.integratedLufs, 'LUFS')}</dd></div>
            <div><dt>Peak</dt><dd>{num(r.levels.peakDbfs, 'dBFS')}</dd></div>
            <div><dt>RMS</dt><dd>{num(r.levels.rmsDbfs, 'dB')}</dd></div>
            <div><dt>Spectral centroid</dt><dd>{(r.levels.spectralCentroidHz / 1000).toFixed(2)} kHz</dd></div>
            <div><dt>Tuning</dt><dd>{r.key.tuningCents === null ? '—' : `${r.key.tuningCents >= 0 ? '+' : ''}${r.key.tuningCents.toFixed(0)} cents`}</dd></div>
          </dl>
          {r.tempo.note && <p class="muted">{r.tempo.note}</p>}
          {r.tempo.bpm && <p class="muted">Half and double time: {r.tempo.alternatives.join(' / ')} BPM. {r.material.reason}</p>}
        </div>
      </div>

      <div class="card list">
        <div><b>Compatible scales</b>{r.scales.compatible.length ? r.scales.compatible.map((s) => <span class="chip" key={s.id} title={`${pct(s.coverage)} of the detected notes`}>{s.name}</span>) : <span class="muted"> none cover 90% of the notes</span>}</div>
        {r.notes && r.notes.length > 0 && <div><b>Notes played (lowest clear line)</b>{summariseNotes(r.notes).map((n) => <span class="chip" key={n.note} title={`${n.count}× · ${n.hz.toFixed(1)} Hz · ${n.cents >= 0 ? '+' : ''}${n.cents} cents from A = 440`}>{n.note} <span class="muted">{n.hz.toFixed(1)} Hz {n.cents >= 0 ? '+' : ''}{n.cents}¢</span></span>)}</div>}
        <div><b>Chords (estimated)</b>{r.chords.progression.length ? r.chords.progression.map((c, i) => <span class="chip" key={i}>{c}</span>) : <span class="muted"> none detected</span>}<span class="muted"> {pct(r.chords.confidence)} of the time covered</span></div>
        <div><b>Notes outside {r.outOfScale.scale}</b>{r.outOfScale.notes.length ? r.outOfScale.notes.map((n) => <span class="chip warn" key={n.note}>{n.note} {pct(n.share)}</span>) : <span class="muted"> none above 5%</span>}</div>
        <div><b>Camelot</b><span class="chip accent">{r.paths.camelot}</span>{r.paths.compatible.map((c) => <span class="chip" key={c.code} title={c.why}>{c.code} · {c.key}</span>)}</div>
        <div><b>Transpose</b>{r.paths.transpositions.filter((t) => t.mixesWithOriginal).map((t) => <span class="chip" key={t.semitones}>{t.semitones > 0 ? '+' : ''}{t.semitones} → {t.key} ({t.camelot})</span>)}<span class="muted"> shifts that stay next to the original on the wheel</span></div>
      </div>

      <h3 class="goals-title">SCALE BY GOAL</h3>
      <div class="goals">
        {r.scales.byGoal.map((g) => (
          <div class="card goal" key={g.goal}><small>{g.goal.toUpperCase()}</small><b>{g.scale}</b><p>{g.why}</p></div>
        ))}
      </div>
      <p class="muted">{r.scales.disclaimer}</p>
    </section>
  );
}
