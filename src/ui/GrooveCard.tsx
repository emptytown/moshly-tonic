import type { AnalysisResult } from '@emptytown/mcore/music';
import { fmtTime } from '../state/slots';

type Groove = NonNullable<AnalysisResult['groove']>;

const PATTERN: Record<Groove['pattern'], string> = {
  backbeat: 'backbeat (snare on 2 and 4)', 'half-time': 'half-time (snare on 3)', 'four-on-the-floor': 'four on the floor',
  'one-drop': 'one drop (kick and snare on 3)', other: 'its own pattern', none: 'no drums',
};
const GRID: Record<Groove['grid'], string> = { quarter: 'quarter notes', '8th': '8ths', '16th': '16ths', triplet: 'triplets' };

/** The groove in one line: tempo, bar, feel, pattern. */
function headline(g: Groove): string {
  const feel = g.feel === 'straight' ? 'straight' : g.feel === 'triplet' ? 'triplet feel' : `${g.feel} ${Math.round(g.swingPercent)} % (${g.swingLevel}s, +${g.swingMs} ms)`;
  return [`${Math.round(g.bpm)} BPM`, `${g.beatsPerBar}/4`, feel, g.pattern === 'none' || g.pattern === 'other' ? null : g.pattern, g.feel === 'swing' || g.feel === 'shuffle' ? null : GRID[g.grid]].filter(Boolean).join(' · ');
}

/**
 * Groove (Complicated look): the detected beat and drummer's feel, and the delays, pre-delay, release and landing points that
 * sit on it. Rules on the detected values (MCore grooveSuggestions), not a model; landing points only when phrases were found.
 */
export function GrooveCard({ r }: { r: AnalysisResult }) {
  const g = r.groove;
  if (!g) return null;
  const at = (t: number) => fmtTime(r.region.start + t);
  if (g.freeTempo) {
    return (
      <div class="card inner groove">
        <h3>GROOVE</h3>
        <p class="muted">The tempo moves freely here (beats vary by {Math.round(g.beatIntervalCv * 100)} %), so there is no steady grid to time delays to. Use tempo-following delays, or set them by ear.</p>
      </div>
    );
  }
  const fx = g.suggestions.filter((s) => s.kind !== 'landing'), lands = g.suggestions.filter((s) => s.kind === 'landing');
  const pocket = g.snareOffsetMs !== null && Math.abs(g.snareOffsetMs) >= 10 ? `snare ${g.snareOffsetMs > 0 ? 'laid back' : 'pushed'} ${g.snareOffsetMs > 0 ? '+' : ''}${g.snareOffsetMs} ms` : null;
  const unsure = g.feelConfidence < 0.5;
  return (
    <div class="card inner groove">
      <h3>GROOVE · {headline(g)}</h3>
      <p class="muted">
        {g.pattern === 'none' ? 'No drums found: the feel comes from the other parts.' : `The drums play ${PATTERN[g.pattern]}`}
        {pocket ? `, ${pocket}` : ''}{g.timing ? `, ${g.timing}` : ''}.
        {unsure && ' The feel is not confirmed: the selection is short or has few off-beat notes.'}
      </p>
      <ul class="groove-list">
        {fx.map((s) => (
          <li key={s.label}>
            <b>{s.label}</b>
            <span class="mono">{s.ms.map((m) => `${m} ms`).join(' / ')}</span>
            <small class="muted">{s.why}</small>
          </li>
        ))}
      </ul>
      {lands.length > 0 && g.phrase && (
        <>
          <p class="muted">Phrases of {g.phrase.bars} bars: land on these, with a fill in the beats before.</p>
          <ul class="groove-list">
            {g.phrase.landings.slice(0, 4).map((l) => (
              <li key={l.bar}><b>Bar {l.bar + 1}</b><span class="mono">{at(l.time)}</span><small class="muted">fill from {at(l.fillFrom)}</small></li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
