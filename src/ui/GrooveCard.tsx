import type { AnalysisResult } from '@emptytown/mcore/music';
import { fmtTime } from '../state/slots';
import { engineText } from '../lib/engineText';
import { t } from '../lib/lang';

type Groove = NonNullable<AnalysisResult['groove']>;

const PATTERN: Record<Groove['pattern'], string> = {
  backbeat: t('backbeat (snare on 2 and 4)'), 'half-time': t('half-time (snare on 3)'), 'four-on-the-floor': t('four on the floor'),
  'one-drop': t('one drop (kick and snare on 3)'), other: t('its own pattern'), none: t('no drums'),
};
const GRID: Record<Groove['grid'], string> = { quarter: t('quarter notes'), '8th': t('8ths'), '16th': t('16ths'), triplet: t('triplets') };

/** The groove in one line: tempo, bar, feel, pattern. */
function headline(g: Groove): string {
  const feel = g.feel === 'straight' ? t('straight') : g.feel === 'triplet' ? t('triplet feel') : `${g.feel} ${Math.round(g.swingPercent)} % (${GRID[g.swingLevel ?? g.grid]}, +${g.swingMs} ms)`;
  return [`${Math.round(g.bpm)} BPM`, `${g.beatsPerBar}/4`, feel, g.pattern === 'none' || g.pattern === 'other' ? null : engineText(g.pattern), g.feel === 'swing' || g.feel === 'shuffle' ? null : GRID[g.grid]].filter(Boolean).join(' · ');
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
        <p class="muted">{t('The tempo moves freely here (beats vary by {n} %), so there is no steady grid to time delays to. Use tempo-following delays, or set them by ear.', { n: Math.round(g.beatIntervalCv * 100) })}</p>
      </div>
    );
  }
  const fx = g.suggestions.filter((s) => s.kind !== 'landing'), lands = g.suggestions.filter((s) => s.kind === 'landing');
  const pocket = g.snareOffsetMs !== null && Math.abs(g.snareOffsetMs) >= 10 ? g.snareOffsetMs > 0 ? t('snare laid back +{n} ms', { n: g.snareOffsetMs }) : t('snare pushed {n} ms', { n: g.snareOffsetMs }) : null;
  const unsure = g.feelConfidence < 0.5;
  return (
    <div class="card inner groove">
      <h3>GROOVE · {headline(g)}</h3>
      <p class="muted">
        {g.pattern === 'none' ? t('No drums found: the feel comes from the other parts.') : t('The drums play {pattern}', { pattern: PATTERN[g.pattern] })}
        {pocket ? `, ${pocket}` : ''}{g.timing ? `, ${engineText(g.timing)}` : ''}.
        {unsure && ` ${t('The feel is not confirmed: the selection is short or has few off-beat notes.')}`}
      </p>
      <ul class="groove-list">
        {fx.map((s) => (
          <li key={s.label}>
            <b>{engineText(s.label)}</b>
            <span class="mono">{s.ms.map((m) => `${m} ms`).join(' / ')}</span>
            <small class="muted">{engineText(s.why)}</small>
          </li>
        ))}
      </ul>
      {lands.length > 0 && g.phrase && (
        <>
          <p class="muted">{t('Phrases of {n} bars: land on these, with a fill in the beats before.', { n: g.phrase.bars })}</p>
          <ul class="groove-list">
            {g.phrase.landings.slice(0, 4).map((l) => (
              <li key={l.bar}><b>{t('Bar {n}', { n: l.bar + 1 })}</b><span class="mono">{at(l.time)}</span><small class="muted">{t('fill from {time}', { time: at(l.fillFrom) })}</small></li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
