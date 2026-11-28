import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MAX_ANALYSIS_SECONDS, SLOTS_COMPLEX, SLOTS_SIMPLE } from '../analysis/constants';
import type { AnalysisResult, Stage } from '../analysis/types';
import { decodeBuffer, decodeFile, extractRegion, validateFile, type Decoded } from '../audio/decode';
import { cancelAnalysis, isCancelled, runAnalysis } from '../audio/runner';
import {
  addSlot, clampRegion, fingerprint, fmtTime, isFull, loadSlots, regionSeconds, removeSlot, renameSlot, saveSlots, updateSlot, type Region, type Slot,
} from '../state/slots';
import { computeSpectrogram, type Spectrogram } from '../engine/spectrogram';
import { canUseComplicated, COMPLICATED_MIN_PLAN, getPlan, loadLook, planFromMessage, rememberPlan, saveLook, type Look, type Plan } from '../state/plan';
import { createMoshlyShell } from '../lib/moshlyShell';
import { Explorer } from './Explorer';
import { Recorder } from './Recorder';
import { Results, download } from './Results';
import { Overview, SLOT_COLORS, Waveform, clampView, type View } from './Waveform';

/** Browshly (moshly.io/app?app=tonic): see src/lib/moshlyShell.ts. Outside the frame everything below does nothing. */
const shell = createMoshlyShell({ app: 'tonic' });

interface Entry { label: string; region: Region; result: AnalysisResult }
const STAGES: Record<Stage, string> = { 'loading-engine': 'Loading the analysis engine', spectrum: 'Reading the spectrum', tempo: 'Finding the tempo', loudness: 'Measuring loudness', summary: 'Summarising' };

export function App() {
  const [dec, setDec] = useState<Decoded | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [draft, setDraft] = useState<Region | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [view, setView] = useState<View>({ start: 0, end: 1 });
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState<{ label: string; stage: Stage; fraction: number } | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [tab, setTab] = useState(0);
  const [plan, setPlan] = useState<Plan>(() => getPlan());
  useEffect(() => {
    if (!shell.inShell) return;
    const on = (e: MessageEvent) => { const p = planFromMessage(e, window.parent); if (p) { rememberPlan(p); setPlan(p); } };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  const [look, setLook] = useState<Look>(() => loadLook(plan));
  // The plan can arrive after the first paint (Browshly sends it once the frame loads): bring back a saved Complicated choice then.
  useEffect(() => { if (canUseComplicated(plan)) setLook(loadLook(plan)); }, [plan]);
  // Browshly paints its bar in the app's colours.
  useEffect(() => { shell.setTheme(shell.themeFromCss(document.body)); }, []);
  const [spectro, setSpectro] = useState<Spectrogram | null>(null);
  const [spectroBusy, setSpectroBusy] = useState(false);
  const [lockNote, setLockNote] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const ctx = useRef<AudioContext | null>(null);
  const src = useRef<AudioBufferSourceNode | null>(null);
  const raf = useRef(0);
  /** Bumped whenever the file changes or an analysis is cancelled: a result that comes back for an older value is dropped. */
  const epoch = useRef(0);
  const ingestId = useRef(0);
  const storeKey = useMemo(() => (dec ? fingerprint(dec.name, dec.size, dec.duration) : ''), [dec]);

  useEffect(() => { if (dec) saveSlots(storeKey, slots); }, [slots, storeKey, dec]);
  useEffect(() => () => stop(), []);
  // The spectrogram is computed only when the Complicated look is on, in small slices, and is thrown away with the file.
  useEffect(() => {
    if (look !== 'complex' || !dec || spectro) return;
    let cancelled = false; setSpectroBusy(true);
    void computeSpectrogram(dec.audio.getChannelData(0), dec.audio.sampleRate, {}, () => {}, () => cancelled).then((r) => { if (!cancelled && r) setSpectro(r); if (!cancelled) setSpectroBusy(false); });
    return () => { cancelled = true; setSpectroBusy(false); };
  }, [look, dec, spectro]);
  const chooseLook = (l: Look) => {
    if (l === 'complex' && !canUseComplicated(plan)) { setLockNote(true); return; }
    setLockNote(false); setLook(l); saveLook(l);
  };

  async function load(file: File | undefined) {
    if (!file) return;
    setError(null);
    const problem = validateFile(file);
    if (problem) { setError(problem); return; }
    await ingest(() => decodeFile(file));
  }
  /** A take recorded in the app goes the same way as a dropped file. */
  async function loadRecording(blob: Blob, name: string) {
    setError(null);
    await ingest(async () => decodeBuffer(await blob.arrayBuffer(), name, blob.size));
  }
  async function ingest(decode: () => Promise<Decoded>) {
    stop(); setDecoding(true);
    const mine = ++ingestId.current;
    try {
      const d = await decode();
      if (mine !== ingestId.current) return; // a newer file was chosen while this one decoded
      epoch.current++; cancelAnalysis(); setBusy(null);
      setDec(d); setSpectro(null); setSlots(loadSlots(fingerprint(d.name, d.size, d.duration))); setDraft(null); setEditingId(null);
      setEntries([]); setTab(0); setPlayhead(0); setView({ start: 0, end: d.duration });
    } catch (e) { if (mine === ingestId.current) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (mine === ingestId.current) setDecoding(false); }
  }

  function stop() {
    cancelAnimationFrame(raf.current);
    try { src.current?.stop(); } catch { /* not started */ }
    src.current = null; setPlaying(false);
  }
  function playRange(from: number, to: number) {
    ctx.current ??= new AudioContext();
    const a = ctx.current; void a.resume();
    stop();
    const s = a.createBufferSource(); s.buffer = dec!.audio; s.connect(a.destination);
    const t0 = a.currentTime; s.start(0, from, to - from); src.current = s; setPlaying(true);
    s.onended = () => { if (src.current === s) { src.current = null; setPlaying(false); cancelAnimationFrame(raf.current); } };
    const tick = () => { setPlayhead(Math.min(to, from + (a.currentTime - t0))); raf.current = requestAnimationFrame(tick); };
    tick();
  }
  function play() {
    if (!dec) return;
    if (playing) { stop(); return; }
    playRange(draft ? draft.start : playhead >= dec.duration - 0.05 ? 0 : playhead, draft ? draft.end : dec.duration);
  }
  /** Double tap: play the selection under the finger (draft first, then saved ones); on empty waveform, clear the draft. */
  function doubleTap(t: number) {
    if (!dec) return;
    const hit: Region | undefined = draft && t >= draft.start && t <= draft.end ? draft : slots.find((s) => t >= s.start && t <= s.end);
    if (hit) { if (playing) stop(); else playRange(hit.start, hit.end); }
    else { stop(); setDraft(null); setEditingId(null); }
  }

  async function analyse(region: Region, label: string) {
    if (!dec || busy) return false;
    setError(null);
    const mine = epoch.current;
    try {
      setBusy({ label, stage: 'loading-engine', fraction: 0 });
      const r = clampRegion(region, dec.duration);
      const part = extractRegion(dec.audio, r.start, r.end);
      const result = await runAnalysis(
        { ...part, fileName: dec.name, fileDurationSeconds: dec.duration, fileSampleRate: dec.header.sampleRate, fileChannels: dec.header.channels ?? dec.audio.numberOfChannels, regionStart: r.start },
        (stage, fraction) => setBusy({ label, stage, fraction }),
      );
      if (mine !== epoch.current) return false;
      setEntries((prev) => { const i = prev.findIndex((e) => e.label === label); const e = { label, region: r, result }; const next = i >= 0 ? prev.map((x, j) => (j === i ? e : x)) : [...prev, e]; setTab(i >= 0 ? i : next.length - 1); return next; });
      return true;
    } catch (e) { if (!isCancelled(e) && mine === epoch.current) setError(e instanceof Error ? e.message : String(e)); return false; }
    finally { if (mine === epoch.current) setBusy(null); }
  }
  const cancel = () => { epoch.current++; cancelAnalysis(); setBusy(null); };
  async function analyseAll() { for (const s of shown) { if (!(await analyse(s, `${s.name}`))) break; } }

  const saveDraft = () => {
    if (!draft) return;
    try {
      if (editingId) setSlots((s) => updateSlot(s, editingId, draft));
      else setSlots((s) => addSlot(s, draft, undefined, cap));
      setDraft(null); setEditingId(null);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const editSlot = (s: Slot) => { setDraft({ start: s.start, end: s.end }); setEditingId(s.id); };
  const zoom = (f: number) => { const mid = (view.start + view.end) / 2, span = (view.end - view.start) * f; setView(clampView({ start: mid - span / 2, end: mid + span / 2 }, dec!.duration)); };
  const zoomLevel = dec ? dec.duration / (view.end - view.start) : 1;
  const cap = look === 'complex' ? SLOTS_COMPLEX : SLOTS_SIMPLE;
  const shown = useMemo(() => slots.slice(0, cap), [slots, cap]);
  const firstFree = shown.length + 1;
  const wholeRegion: Region = { start: 0, end: dec ? Math.min(dec.duration, MAX_ANALYSIS_SECONDS) : 0 };
  const onDragOver = (e: DragEvent) => { e.preventDefault(); setOver(true); };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); void load(e.dataTransfer?.files?.[0]); };

  return (
    <div class={`app${shell.inShell ? ' framed' : ''}`} onDragOver={onDragOver} onDragLeave={() => setOver(false)} onDrop={onDrop}>
      <header class="top">
        <div class="logo"><span class="mark">T</span><b>Tonic</b></div>
        <div class="right"><span class="muted hide-sm">A free Moshly app</span><span class="pill"><i /> Runs in your browser · nothing is uploaded</span></div>
      </header>

      <main>
        {error && <div class="error" role="alert">{error}</div>}

        {!dec && (
          <>
            <div class="hero"><h1>Find the key. Keep it private.</h1><p>Drop a song, loop or one-shot. Tonic reads its key, scale, BPM and loudness right here in your browser.</p></div>
            <button class={`drop ${over ? 'over' : ''}`} onClick={() => input.current?.click()} disabled={decoding} aria-busy={decoding}>
              <svg width="56" height="56" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 16V4m0 0L8 8m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
              <strong>{decoding ? 'Decoding…' : 'Drop an audio file here'}</strong>
              <span>or <u>browse your files</u></span>
              <span class="chips"><span class="chip">WAV</span><span class="chip">MP3</span><span class="chip">FLAC</span><span class="chip">OGG</span><span class="chip">Max 25 MB</span><span class="chip">{MAX_ANALYSIS_SECONDS} s per analysis</span></span>
            </button>
            <div class="rec-or"><span>or record it live</span><Recorder onRecorded={loadRecording} onError={setError} onStart={() => setError(null)} disabled={decoding} label="Record with the microphone" /></div>
            <ul class="facts"><li><b>No uploads</b>Analysis runs in a Web Worker</li><li><b>No sign-up</b>Free, no account needed</li><li><b>Exports JSON</b>Full result, one click</li></ul>
          </>
        )}
        <input ref={input} type="file" hidden accept=".wav,.mp3,.flac,.ogg,audio/wav,audio/mpeg,audio/flac,audio/ogg" onChange={(e) => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />

        {dec && (
          <>
            <div class="title"><h1>Pick what to analyse</h1><p>Drag on the waveform to select a region. Save up to {cap} selections, then analyse any of them or all together. Selections are limited to {MAX_ANALYSIS_SECONDS} s on the free plan.</p></div>
            <section class="card audio">
              <div class="row between wrap gap">
                <div><b class="fname" title={dec.name}>{dec.name}</b><div class="muted">{fmtTime(dec.duration, 0)} · {dec.header.sampleRate ? `${(dec.header.sampleRate / 1000).toFixed(1)} kHz` : 'sample rate n/a'} · {dec.audio.numberOfChannels === 1 ? 'mono' : 'stereo'} · {(dec.size / 1048576).toFixed(1)} MB</div></div>
                <div class="row gap center wrap">
                  <div class="seg" role="group" aria-label="Waveform look">
                    <button aria-pressed={look === 'simple'} onClick={() => chooseLook('simple')}>Simplified</button>
                    <button aria-pressed={look === 'complex'} onClick={() => chooseLook('complex')} title={canUseComplicated(plan) ? 'Spectrum behind the waveform' : `Part of the ${COMPLICATED_MIN_PLAN[0].toUpperCase() + COMPLICATED_MIN_PLAN.slice(1)} plan and above`}>Complicated{!canUseComplicated(plan) && <span class="lock">Solo+</span>}</button>
                  </div>
                  <Recorder onRecorded={loadRecording} onError={setError} onStart={() => { stop(); setError(null); }} disabled={decoding} />
                  <button class="btn" onClick={() => input.current?.click()}>Replace file</button>
                </div>
              </div>
              {lockNote && <p class="notice" role="status">The Complicated look (the spectrum behind the waveform) is part of the Solo plan and above. <a href="https://moshly.io/pricing" target={shell.hubLinkTarget} rel="noopener">See plans</a></p>}
              {spectroBusy && <p class="muted" role="status" aria-live="polite">Rendering the spectrum…</p>}
              <Waveform audio={dec.audio} slots={shown} draft={draft} editingId={editingId} playhead={playhead} view={view} onView={setView} onDraft={(r) => { setDraft(r); if (!r) setEditingId(null); }} onSeek={(t) => { if (!playing) setPlayhead(t); }} onDoubleTap={doubleTap} look={look} spectro={spectro} />
              <div class="ruler" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <span key={i}>{fmtTime(view.start + ((view.end - view.start) * i) / 5, view.end - view.start < 20 ? 1 : 0)}</span>)}</div>
              <Overview min={dec.overview.min} max={dec.overview.max} duration={dec.duration} slots={shown} draft={draft} view={view} onView={setView} />
              <div class="row between wrap gap tools">
                <div class="row gap center wrap">
                  <button class="play" onClick={play} aria-label={playing ? 'Stop' : 'Play'}>{playing ? '■' : '▶'}</button>
                  <span class="muted mono">{fmtTime(playhead)} / {fmtTime(dec.duration)}</span>
                  <button class="chip btn-chip" onClick={() => zoom(1.6)} aria-label="Zoom out">−</button>
                  <span class="chip" aria-live="polite">Zoom {zoomLevel.toFixed(1)}×</span>
                  <button class="chip btn-chip" onClick={() => zoom(1 / 1.6)} aria-label="Zoom in">+</button>
                  <button class="chip btn-chip" onClick={() => setView({ start: 0, end: dec.duration })}>Fit</button>
                </div>
                <span class="muted hint">Pinch or Ctrl + scroll to zoom · two fingers or Shift + scroll to pan · drag to select · double-tap a selection to play it, elsewhere to clear</span>
              </div>

              <hr />
              <div class="row between"><h3>SAVED SELECTIONS · {shown.length} OF {cap}</h3><span class="muted">Saved in this browser only. Time ranges, never audio.</span></div>
              <div class="slots" style={{ '--n': cap }}>
                {Array.from({ length: cap }, (_, i) => {
                  const s = shown[i];
                  if (!s) return <div class="slot empty" key={i}><b>Slot {i + 1} · empty</b><span class="muted">Drag on the waveform, then save it here.</span></div>;
                  return (
                    <div class={`slot ${editingId === s.id ? 'active' : ''}`} key={s.id} style={{ '--c': SLOT_COLORS[i] }}>
                      <div class="row between"><b><i class="dot" />{s.name}</b>{editingId === s.id && <span class="badge accent">Editing</span>}</div>
                      <div class="row gap"><span class="muted">{fmtTime(s.start)} – {fmtTime(s.end)}</span><b>{regionSeconds(s).toFixed(1)} s</b></div>
                      <div class="row gap wrap">
                        <button class="btn sm" onClick={() => void analyse(s, s.name)} disabled={!!busy}>Analyse</button>
                        <button class="btn sm" onClick={() => editSlot(s)}>Edit</button>
                        <button class="btn sm" onClick={() => { const n = prompt('Name this selection', s.name); if (n) setSlots((x) => renameSlot(x, s.id, n)); }}>Rename</button>
                        <button class="btn sm" onClick={() => { setSlots((x) => removeSlot(x, s.id)); if (editingId === s.id) { setEditingId(null); setDraft(null); } }}>Delete</button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div class="row between wrap gap actions">
                <div class="muted">{draft ? <><b class="ink">{editingId ? 'Editing' : 'Selection'}</b> {fmtTime(draft.start)} – {fmtTime(draft.end)} · {regionSeconds(draft).toFixed(1)} s of {MAX_ANALYSIS_SECONDS} s limit<div class="meter"><i style={{ width: `${(regionSeconds(draft) / MAX_ANALYSIS_SECONDS) * 100}%` }} /></div></> : 'No selection yet. Drag on the waveform to make one.'}</div>
                <div class="row gap wrap">
                  <button class="btn" disabled={!draft || (!editingId && isFull(shown, cap))} onClick={saveDraft}>{editingId ? 'Update slot' : isFull(shown, cap) ? `All ${cap} slots used` : `Save to slot ${firstFree}`}</button>
                  <button class="btn" disabled={shown.length === 0 || !!busy} onClick={() => void analyseAll()}>Analyse all saved ({shown.length})</button>
                  <button class="btn" disabled={!!busy} onClick={() => void analyse(wholeRegion, dec.duration > MAX_ANALYSIS_SECONDS ? 'Whole file (first 60 s)' : 'Whole file')}>Analyse whole file{dec.duration > MAX_ANALYSIS_SECONDS ? ' (first 60 s)' : ''}</button>
                  <button class="btn primary" disabled={!draft || !!busy} onClick={() => draft && void analyse(draft, editingId ? slots.find((s) => s.id === editingId)!.name : 'Selection')}>Analyse selection</button>
                </div>
              </div>
              {busy && <div class="progress" role="status" aria-live="polite"><i style={{ width: `${Math.round(((Object.keys(STAGES).indexOf(busy.stage) + busy.fraction) / 5) * 100)}%` }} /><span>{busy.label}: {STAGES[busy.stage]}…</span><button class="btn sm" onClick={cancel}>Cancel</button></div>}
            </section>

            {entries.length > 0 && (
              <>
                <div class="tabs" role="tablist">{entries.map((e, i) => <button role="tab" aria-selected={i === tab} class={i === tab ? 'on' : ''} key={e.label} onClick={() => setTab(i)}>{e.label}</button>)}
                  {entries.length > 1 && <button class="btn sm" onClick={() => download(`${dec.name.replace(/\.[^.]+$/, '')}.tonic.json`, { schema: 'tonic.export/1', results: entries.map((e) => ({ label: e.label, ...e.result })) })}>Export all JSON</button>}</div>
                <Results label={entries[tab].label} r={entries[tab].result} />
                {look === 'complex'
                  ? <Explorer r={entries[tab].result} />
                  : <section class="card teaser"><div><h3>EXPLORER</h3><p class="muted">Choose a mood and get the notes of the scale, chords, progressions you can hear, tempo and delay ideas, and 4 saved selections instead of 2.</p></div><button class="btn" onClick={() => chooseLook('complex')}>Try the Complicated look <span class="lock">Solo+</span></button></section>}
              </>
            )}
            <p class="muted">Your audio stays on this device. Nothing is sent to a server.</p>
          </>
        )}
      </main>
      <footer>Tonic is free software under the AGPL-3.0 · <a href="https://github.com/emptytown/moshly-tonic" rel="noopener">Source code</a> · A Moshly app</footer>
    </div>
  );
}
