import { useEffect, useRef, useState } from 'preact/hooks';
import { canRecord, extensionOf, MAX_RECORD_SECONDS, micErrorMessage, startRecording, type Recording } from '../audio/record';
import { fmtTime } from '../state/slots';

interface Props {
  /** Called with the finished take. */
  onRecorded: (blob: Blob, name: string) => void;
  onError: (message: string) => void;
  /** Called when a take starts (stop playback, clear old errors). */
  onStart?: () => void;
  disabled?: boolean;
  /** Label of the idle button. */
  label?: string;
}

const BARS = 96;
const stamp = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`; };

/** Voice-memo style recorder: a red button, then a live scrolling level strip, a clock, and stop / cancel. Same in both looks. */
export function Recorder({ onRecorded, onError, onStart, disabled, label = 'Record' }: Props) {
  const [state, setState] = useState<'idle' | 'asking' | 'recording' | 'saving'>('idle');
  const [seconds, setSeconds] = useState(0);
  const rec = useRef<Recording | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const levels = useRef<number[]>([]);

  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; rec.current?.cancel(); rec.current = null; }; }, []);

  useEffect(() => {
    if (state !== 'recording') return;
    levels.current = [];
    let raf = 0, last = 0;
    const draw = (now: number) => {
      const r = rec.current; if (!r) return;
      if (now - last > 40) { last = now; levels.current.push(r.level()); if (levels.current.length > BARS) levels.current.shift(); setSeconds(r.elapsed()); }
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
      rec.current = r; setSeconds(0); setState('recording');
    }
    catch (e) { if (!alive.current) return; setState('idle'); onError(micErrorMessage(e)); }
  }
  async function finish() {
    const r = rec.current; if (!r) return;
    rec.current = null; setState('saving');
    try { const { blob, mime } = await r.stop(); onRecorded(blob, `Recording ${stamp()}.${extensionOf(mime)}`); }
    catch (e) { onError(e instanceof Error ? e.message : 'The recording could not be saved.'); }
    setState('idle');
  }
  function cancel() { rec.current?.cancel(); rec.current = null; setState('idle'); }

  if (!canRecord()) return null;
  if (state === 'recording' || state === 'saving') {
    return (
      <div class="recorder live" role="group" aria-label="Recording">
        <span class="rec-dot" aria-hidden="true" />
        <span class="rec-time" role="timer" aria-live="off">{fmtTime(seconds, 1)}</span>
        <canvas ref={canvas} class="rec-level" width={BARS * 4} height={44} aria-hidden="true" />
        <span class="muted rec-max hide-sm">up to {MAX_RECORD_SECONDS / 60} min</span>
        <button class="btn" onClick={cancel} disabled={state === 'saving'}>Cancel</button>
        <button class="btn rec-stop" onClick={() => void finish()} disabled={state === 'saving'} aria-label="Stop and use this recording"><i aria-hidden="true" />{state === 'saving' ? 'Saving…' : 'Stop'}</button>
      </div>
    );
  }
  return (
    <button class="btn rec-start" onClick={() => void begin()} disabled={disabled || state === 'asking'} aria-busy={state === 'asking'}>
      <i aria-hidden="true" />{state === 'asking' ? 'Waiting for the microphone…' : label}
    </button>
  );
}
