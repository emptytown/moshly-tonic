import { SheetClose } from './SheetClose';
import { useEffect, useRef, useState } from 'preact/hooks';
import { openLiveInput, type LiveFrame, type LiveInput } from '../audio/live';
import { micErrorMessage } from '../audio/record';
import { hex6, rgbOf, skinColor } from '../lib/skin';
import { t } from '../lib/lang';

const HOLD_MS = 1500;
const fmtDb = (d: number) => (Number.isFinite(d) && d > -120 ? `${d >= 0 ? '+' : ''}${d.toFixed(1)}` : '—'); // silence reads as a dash, not minus infinity

/**
 * INPUT: the microphone, live. Peak (dBFS, with a 1.5 s hold), an A-weighted meter (Fast, Slow, LAeq, LCpeak, true peak),
 * a tuner (note, Hz, cents) and a third-octave RTA (bands with too few FFT bins drawn faint).
 * Nothing is recorded or sent; the microphone is released on close.
 */
export function InputScreen({ onClose }: { onClose(): void }) {
  const [frame, setFrame] = useState<LiveFrame | null>(null);
  const [hold, setHold] = useState(-Infinity);
  const [error, setError] = useState<string | null>(null);
  const rta = useRef<HTMLCanvasElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const peaks = useRef<number[]>([]);

  const liveRef = useRef<LiveInput | null>(null);
  useEffect(() => {
    let live: LiveInput | null = null, raf = 0, holdAt = 0, holdDb = -Infinity, closed = false;
    const back = document.activeElement as HTMLElement | null; sheet.current?.focus();
    const html = document.documentElement, was = html.style.overflow; html.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const hidden = () => { if (document.hidden) onClose(); };
    document.addEventListener('keydown', esc); document.addEventListener('visibilitychange', hidden);
    const tick = () => {
      if (!live) return;
      const f = live.read(), now = performance.now();
      if (f.peakDb >= holdDb || now - holdAt > HOLD_MS) { holdDb = f.peakDb; holdAt = now; setHold(holdDb); }
      setFrame(f); draw(f);
      raf = requestAnimationFrame(tick);
    };
    openLiveInput().then((l) => { if (closed) { l.close(); return; } live = l; liveRef.current = l; tick(); }, (e) => setError(micErrorMessage(e)));
    return () => {
      closed = true; cancelAnimationFrame(raf); live?.close();
      document.removeEventListener('keydown', esc); document.removeEventListener('visibilitychange', hidden);
      html.style.overflow = was; back?.focus?.();
    };
  }, []);

  /** Third-octave bars, -90..0 dB, with a falling peak tick per band. */
  function draw(f: LiveFrame) {
    const c = rta.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const ink = hex6(skinColor('--nb-ink', '#ffffff'), '#ffffff'), [ir, ig, ib] = rgbOf(ink), bar = hex6(skinColor('--tonic-level', '#d8ff54'), '#d8ff54'), hot = hex6(skinColor('--tonic-level-hot', '#ff5a5a'), '#ff5a5a');
    const n = f.bands.length, gap = 2, bw = (w - gap * (n - 1)) / n, top = 4, bottom = h - 18, span = bottom - top;
    const y = (db: number) => top + span * (1 - Math.max(0, Math.min(1, (db + 90) / 90)));
    g.strokeStyle = `rgba(${ir},${ig},${ib},0.08)`; g.lineWidth = 1;
    for (const d of [-80, -60, -40, -20]) { const yy = Math.round(y(d)) + 0.5; g.beginPath(); g.moveTo(0, yy); g.lineTo(w, yy); g.stroke(); }
    g.font = '700 10px "Inter Tight", Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    f.bands.forEach((b, i) => {
      const x = i * (bw + gap), yy = y(b.db);
      peaks.current[i] = Math.max(Number.isFinite(b.db) ? b.db : -90, (peaks.current[i] ?? -90) - 0.6);
      g.globalAlpha = b.reliable ? 1 : 0.35;
      g.fillStyle = b.db > -12 ? hot : bar; g.fillRect(x, yy, bw, bottom - yy);
      g.globalAlpha = 1;
      g.fillStyle = ink; g.fillRect(x, y(peaks.current[i]) - 1, bw, 2);
      if ([31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000].includes(b.nominal)) { g.fillStyle = `rgba(${ir},${ig},${ib},0.6)`; g.fillText(b.nominal >= 1000 ? `${b.nominal / 1000}k` : String(b.nominal), x + bw / 2, h - 4); }
    });
  }

  const p = frame?.pitch ?? null, cents = p ? p.cents : 0, inTune = !!p && Math.abs(cents) <= 5;
  const meter = Math.max(0, Math.min(1, ((frame?.peakDb ?? -Infinity) + 60) / 60));
  return (
    <div class="report-sheet input-screen" role="dialog" aria-modal="true" aria-label={t('Input')} tabIndex={-1} ref={sheet}>
      <div class="report-top"><h2>{t('Input')}</h2></div>
      <div class="report-body">
        {error && <p class="error" role="alert">{error}</p>}
        <section class="card in-peak" aria-label={t('Peak')}>
          <small>{t('PEAK')}</small>
          <div class="row between"><b class="big mono" aria-live="off">{fmtDb(frame?.peakDb ?? -Infinity)}<span> dBFS</span></b><span class="muted mono">{t('hold {level}', { level: fmtDb(hold) })}</span></div>
          <div class={`in-meter ${(frame?.peakDb ?? -99) > -3 ? 'hot' : (frame?.peakDb ?? -99) > -12 ? 'warm' : ''}`}><i style={{ width: `${meter * 100}%` }} /></div>
          <span class="muted">RMS {fmtDb(frame?.rmsDb ?? -Infinity)} dBFS</span>
        </section>
        <section class="card in-levels" aria-label={t('Sound level, A-weighted')}>
          <div class="row between"><small>{t('LEVEL · dBFS(A)')}</small><button class="chip btn-chip" onClick={() => liveRef.current?.resetMeter()}>{t('Reset')}</button></div>
          <div class="in-grid mono">
            <div><small>LAF</small><b>{fmtDb(frame?.levels.laf ?? -Infinity)}</b><span class="muted">max {fmtDb(frame?.levels.lafMax ?? -Infinity)}</span></div>
            <div><small>LAS</small><b>{fmtDb(frame?.levels.las ?? -Infinity)}</b><span class="muted">max {fmtDb(frame?.levels.lasMax ?? -Infinity)}</span></div>
            <div><small>LAeq</small><b>{fmtDb(frame?.levels.laeq ?? -Infinity)}</b><span class="muted">{frame ? `${Math.floor(frame.levels.seconds)} s` : ''}</span></div>
            <div><small>LCpeak</small><b>{fmtDb(frame?.levels.lcpeak ?? -Infinity)}</b><span class="muted">{t('true pk {level}', { level: fmtDb(frame?.levels.truePeak ?? -Infinity) })}</span></div>
          </div>
        </section>
        <section class="card in-tuner" aria-label={t('Tuner')}>
          <small>{t('TUNER')}</small>
          <div class="row between">
            <b class={`note ${inTune ? 'in' : ''}`}>{p ? p.note : '—'}</b>
            <div class="hz"><b class="mono">{p ? p.hz.toFixed(1) : '—'}</b><span> Hz</span><div class="muted mono">{p ? `${cents >= 0 ? '+' : ''}${cents} cents` : t('play a note')}</div></div>
          </div>
          <div class="in-needle" role="img" aria-label={p ? `${p.note}, ${cents >= 0 ? '+' : ''}${cents} cents${inTune ? ', ' + t('in tune') : cents < 0 ? ', ' + t('flat') : ', ' + t('sharp')}` : t('No note')}>
            <span class="window" /><i style={{ left: `${50 + Math.max(-50, Math.min(50, cents))}%`, opacity: p ? 1 : 0.25 }} />
            <span class="side flat" aria-hidden="true">{p && cents < -5 ? `◀ ${t('flat')}` : ''}</span><span class="side sharp" aria-hidden="true">{p && cents > 5 ? `${t('sharp')} ▶` : ''}</span>
          </div>
        </section>
        <section class="card in-rta" aria-label={t('RTA, third-octave levels')}>
          <small>{t('RTA · 1/3 OCTAVE')}</small>
          <canvas ref={rta} class="rta" />
        </section>
        <p class="muted">{t('dBFS from your microphone, not a calibrated SPL meter (phone microphones also roll off the lows). Nothing is recorded or sent.')}</p>
      </div>
      <SheetClose onClose={onClose} label={t('Close the input')} />
    </div>
  );
}
