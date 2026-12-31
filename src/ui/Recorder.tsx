import { Icons } from './RoundButton';
import { useEffect, useRef, useState } from 'preact/hooks';
import { canRecord, extensionOf, MAX_RECORD_SECONDS, micErrorMessage, startRecording, type LiveNote, type Recording } from '../audio/record';
import { fmtTime } from '../state/slots';
import { t } from '../lib/lang';

interface Props {
  /** Called with the finished take. */
  onRecorded: (blob: Blob, name: string) => void;
  onError: (message: string) => void;
  /** Called when a take starts (stop playback, clear old errors). */
  onStart?: () => void;
  disabled?: boolean;
  /** Label of the idle button. */
  label?: string;
  /** The round red Record button with its label under it (the file bar). */
  round?: boolean;
  /** The big round record button of the home screen (v2) instead of a small one. */
  hero?: boolean;
  /** Tells the parent when a take starts and ends (the home screen hides its other content while recording). */
  onLive?: (live: boolean) => void;
}

const BARS = 96;
const stamp = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`; };

/** Voice-memo style recorder: a red button, then a live scrolling level strip, a clock, and stop / cancel. Same in both looks. */
export function Recorder({ onRecorded, onError, onStart, disabled, label = t('Record'), hero, round, onLive }: Props) {
  const [state, setState] = useState<'idle' | 'asking' | 'recording' | 'saving'>('idle');
  const [seconds, setSeconds] = useState(0);
  const rec = useRef<Recording | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const levels = useRef<number[]>([]);
  const [note, setNote] = useState<LiveNote | null>(null);
  const [heard, setHeard] = useState<string[]>([]);
  const lastPitch = useRef(0), held = useRef({ note: '', count: 0 });
  useEffect(() => { onLive?.(state === 'recording' || state === 'saving'); }, [state]);

  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; rec.current?.cancel(); rec.current = null; }; }, []);

  useEffect(() => {
    if (state !== 'recording') return;
    levels.current = [];
    let raf = 0, last = 0;
    const draw = (now: number) => {
      const r = rec.current; if (!r) return;
      if (now - last > 40) { last = now; levels.current.push(r.level()); if (levels.current.length > BARS) levels.current.shift(); setSeconds(r.elapsed()); }
      if (now - lastPitch.current > 150) {
        lastPitch.current = now; const p = r.pitch(); setNote(p);
        // a note counts as heard once it holds for three readings (~0.45 s), so passing glides are not listed
        if (p) { if (held.current.note === p.note) { if (++held.current.count === 3) setHeard((h) => (h[h.length - 1] === p.note ? h : [...h, p.note].slice(-8))); } else held.current = { note: p.note, count: 1 }; }
      }
      const c = canvas.current, g = c?.getContext('2d');
      if (c && g) {
        const w = c.width, h = c.height; g.clearRect(0, 0, w, h);
        g.fillStyle = getComputedStyle(c).getPropertyValue('--bar') || '#ff5a6e';
        const bw = w / BARS;
        levels.current.forEach((v, i) => { const bh = Math.max(3, v * h); g.fillRect((BARS - levels.current.length + i) * bw + 1, (h - bh) / 2, bw - 2, bh); });
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [state]);

  async function begin() {
    onStart?.(); setState('asking');
    try {
      const r = await startRecording(() => void finish());
      // Left while the permission prompt was open: release the microphone instead of recording into nothing.
      if (!alive.current) { r.cancel(); return; }
      rec.current = r; setSeconds(0); setNote(null); setHeard([]); setState('recording');
    }
    catch (e) { if (!alive.current) return; setState('idle'); onError(micErrorMessage(e)); }
  }
  async function finish() {
    const r = rec.current; if (!r) return;
    rec.current = null; setState('saving');
    try { const { blob, mime } = await r.stop(); onRecorded(blob, `${t('Recording')} ${stamp()}.${extensionOf(mime)}`); }
    catch (e) { onError(e instanceof Error ? e.message : t('The recording could not be saved.')); }
    setState('idle');
  }
  function cancel() { rec.current?.cancel(); rec.current = null; setState('idle'); }

  if (!canRecord()) return null;
  if (state === 'recording' || state === 'saving') {
    const needle = note ? Math.max(-50, Math.min(50, note.cents)) : 0;
    return (
      <div class={`recorder live${hero ? ' big' : ''}`} role="group" aria-label={t('Recording')}>
        <div class="rec-head"><span class="rec-dot" aria-hidden="true" /><b>{t('Recording')}</b><span class="rec-time" role="timer" aria-live="off">{fmtTime(seconds, 1)}</span></div>
        <div class="tuner" aria-live="polite">
          <small>{t('NOTE YOU ARE PLAYING')}</small>
          <strong class="tuner-note">{note ? note.note : '—'}</strong>
          <span class="muted">{note ? `${note.hz.toFixed(1)} Hz · ${note.cents === 0 ? t('in tune') : note.cents > 0 ? t('{n} cents sharp', { n: Math.abs(note.cents) }) : t('{n} cents flat', { n: Math.abs(note.cents) })}` : t('Play a single note to see it here')}</span>
          <div class="cents" aria-hidden="true"><i class={`needle${note && Math.abs(note.cents) <= 5 ? ' ok' : ''}`} style={{ left: `${50 + needle}%` }} /><span>−50</span><span>0</span><span>+50</span></div>
        </div>
        <canvas ref={canvas} class="rec-level" width={BARS * 4} height={64} aria-hidden="true" />
        {heard.length > 0 && <p class="muted heard">{t('Heard so far: {notes}', { notes: heard.join(' · ') })}</p>}
        <div class="rec-controls">
          <button class="btn" onClick={cancel} disabled={state === 'saving'}>{t('Cancel')}</button>
          <button class="rec-stop" onClick={() => void finish()} disabled={state === 'saving'} aria-label={t('Stop and use this recording')}><i aria-hidden="true" /></button>
          <span class="muted rec-max">{state === 'saving' ? t('Saving…') : t('up to {n} min', { n: MAX_RECORD_SECONDS / 60 })}</span>
        </div>
      </div>
    );
  }
  if (hero) {
    return (
      <div class="rec-hero">
        <button class="rec-big" onClick={() => void begin()} disabled={disabled || state === 'asking'} aria-busy={state === 'asking'} aria-label={label}><i aria-hidden="true" /></button>
        <b>{state === 'asking' ? t('Waiting for the microphone…') : t('Tap to record')}</b>
        <span class="muted">{t('Up to {n} min · the microphone stays on this device', { n: MAX_RECORD_SECONDS / 60 })}</span>
      </div>
    );
  }
  if (round) {
    return (
      <button type="button" class="rbtn rec-start" data-tone="red" onClick={() => void begin()} disabled={disabled || state === 'asking'} aria-busy={state === 'asking'} aria-label={state === 'asking' ? t('Waiting for the microphone') : label}>
        <span class="rb-disc" aria-hidden="true">{Icons.mic}</span>
        <span class="rb-label" aria-hidden="true">{state === 'asking' ? t('Waiting…') : label}</span>
      </button>
    );
  }
  return (
    <button class="btn rec-start" onClick={() => void begin()} disabled={disabled || state === 'asking'} aria-busy={state === 'asking'}>
      <i aria-hidden="true" />{state === 'asking' ? t('Waiting for the microphone…') : label}
    </button>
  );
}
