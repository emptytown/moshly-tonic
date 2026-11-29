import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MAX_ANALYSIS_SECONDS, SLOTS_COMPLEX, SLOTS_SIMPLE } from '../analysis/constants';
import type { AnalysisResult, Stage } from '../analysis/types';
import { decodeBuffer, decodeFile, extractRegion, validateFile, type Decoded } from '../audio/decode';
import { cancelAnalysis, computeFeatures, isCancelled, runAnalysis } from '../audio/runner';
import type { ChromaFeatures } from '../engine/types';
import { selectionViability } from '../engine/viability';
import {
  addSlot, clampRegion, fingerprint, fmtTime, loadSlots, regionSeconds, removeSlot, saveSlots, updateSlot, type Region, type Slot,
} from '../state/slots';
import { computeSpectrogram, type Spectrogram } from '../engine/spectrogram';
import { canUseComplicated, COMPLICATED_MIN_PLAN, getPlan, loadLook, planFromMessage, rememberPlan, saveLook, type Look, type Plan } from '../state/plan';
import { createMoshlyShell } from '../lib/moshlyShell';
import { Explorer } from './Explorer';
import { DialIcons, RadialDial, type RadialDialItem } from './RadialDial';
import { Recorder } from './Recorder';
import { ReportSheet } from './ReportSheet';
import { Results, download } from './Results';
import { Overview, Waveform, clampView, type View } from './Waveform';

/** Browshly (moshly.io/app?app=tonic): see src/lib/moshlyShell.ts. Outside the frame everything below does nothing. */
const shell = createMoshlyShell({ app: 'tonic' });

interface Entry { label: string; region: Region; result: AnalysisResult }
const STAGES: Record<Stage, string> = { 'loading-engine': 'Loading the analysis engine', spectrum: 'Reading the spectrum', tempo: 'Finding the tempo', loudness: 'Measuring loudness', summary: 'Summarising' };

export function App() {
  const [dec, setDec] = useState<Decoded | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [recLive, setRecLive] = useState(false);
  const [resultsSeen, setResultsSeen] = useState(0);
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
  useEffect(() => { // the Browshly bar takes the app's colours; send them again when the skin's mode changes (light / dark)
    const send = () => shell.setTheme(shell.themeFromCss(document.body));
    send(); window.addEventListener('moshly:skin', send);
    return () => window.removeEventListener('moshly:skin', send);
  }, []);
  const [spectro, setSpectro] = useState<Spectrogram | null>(null);
  const [spectroBusy, setSpectroBusy] = useState(false);
  const [lockNote, setLockNote] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  /** Chroma of the whole file, computed once after loading: every selection's viability is read from it. */
  const [feats, setFeats] = useState<ChromaFeatures | null>(null);
  const [draftViability, setDraftViability] = useState<number | null>(null);
  const [carry, setCarry] = useState<{ x: number; y: number; target: number | null } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const ctx = useRef<AudioContext | null>(null);
  const src = useRef<AudioBufferSourceNode | null>(null);
  const raf = useRef(0);
  /** Bumped whenever the file changes or an analysis is cancelled: a result that comes back for an older value is dropped. */
  const epoch = useRef(0);
  const ingestId = useRef(0);
  const storeKey = useMemo(() => (dec ? fingerprint(dec.name, dec.size, dec.duration) : ''), [dec]);

  useEffect(() => { if (dec) saveSlots(storeKey, slots); }, [slots, storeKey, dec]);
  useEffect(() => {
    setFeats(null);
    if (!dec) return;
    const ctl = new AbortController(), a = dec.audio, n = a.length, mono = new Float32Array(n);
    for (let c = 0; c < a.numberOfChannels; c++) { const d = a.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / a.numberOfChannels; }
    computeFeatures(mono, a.sampleRate, ctl.signal).then(setFeats, () => { /* no viability for this file: the rest works */ });
    return () => ctl.abort();
  }, [dec]);
  // The selection's viability follows it, a moment after it stops moving (each answer reads up to 60 s of frames).
  useEffect(() => {
    if (!feats || !draft) { setDraftViability(null); return; }
    const t = setTimeout(() => setDraftViability(selectionViability(feats, draft.start, draft.end)?.viability ?? null), 120);
    return () => clearTimeout(t);
  }, [feats, draft?.start, draft?.end]);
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
  /** Double tap: play the selection under the finger (draft first, then saved ones). It never clears a selection: that was too easy by accident. */
  function doubleTap(t: number) {
    if (!dec) return;
    const hit: Region | undefined = draft && t >= draft.start && t <= draft.end ? draft : slots.find((s) => t >= s.start && t <= s.end);
    if (hit) { if (playing) stop(); else playRange(hit.start, hit.end); }
    else stop();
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
  const zoomToDraft = () => { if (!draft || !dec) return; const pad = Math.max(0.5, (draft.end - draft.start) * 0.15); setView(clampView({ start: draft.start - pad, end: draft.end + pad }, dec.duration)); };
  const deleteSlot = (s: Slot) => { setSlots((x) => removeSlot(x, s.id)); if (editingId === s.id) { setEditingId(null); setDraft(null); } };
  const zoomLevel = dec ? dec.duration / (view.end - view.start) : 1;
  const cap = look === 'complex' ? SLOTS_COMPLEX : SLOTS_SIMPLE;
  const shown = useMemo(() => slots.slice(0, cap), [slots, cap]);
  const slotViability = useMemo(() => shown.map((x) => (feats ? selectionViability(feats, x.start, x.end)?.viability ?? null : null)), [feats, shown]);
  const wholeRegion: Region = { start: 0, end: dec ? Math.min(dec.duration, MAX_ANALYSIS_SECONDS) : 0 };
  const onDragOver = (e: DragEvent) => { e.preventDefault(); setOver(true); };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); void load(e.dataTransfer?.files?.[0]); };

  // A new result: bring it into view (on a phone it is below the waveform), once per new result.
  useEffect(() => {
    if (entries.length && entries.length !== resultsSeen) {
      setResultsSeen(entries.length);
      const el = document.querySelector('.results');
      const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  }, [entries.length]);

  /** The Moshly radial dial: the same actions as the page, one thumb away (only what applies right now). */
  const dialItems = (): RadialDialItem[] => {
    if (!dec) return [];
    const draftLabel = editingId ? slots.find((x) => x.id === editingId)?.name ?? 'Selection' : 'Selection';
    const analyseKids: RadialDialItem[] = [
      ...(draft ? [{ id: 'sel', label: 'Selection', icon: DialIcons.selection, color: 'var(--ring-1)', onClick: () => void analyse(draft, draftLabel) }] : []),
      ...(shown.length ? [{ id: 'all', label: `All slots (${shown.length})`, icon: DialIcons.all, color: 'var(--ring-3)', onClick: () => void analyseAll() }] : []),
      { id: 'whole', label: 'Whole file', icon: DialIcons.whole, color: 'var(--ring-4)', onClick: () => void analyse(wholeRegion, dec.duration > MAX_ANALYSIS_SECONDS ? 'Whole file (first 60 s)' : 'Whole file') },
    ];
    return [
      { id: 'analyse', label: 'Analyse', icon: DialIcons.analyse, color: 'var(--ring-1)', children: analyseKids },
      { id: 'play', label: playing ? 'Stop' : draft ? 'Play selection' : 'Play', icon: playing ? DialIcons.stop : DialIcons.play, color: 'var(--ring-3)', onClick: play },
      ...(entries.length ? [{ id: 'report', label: 'Report', icon: DialIcons.report, color: 'var(--ring-2)', onClick: () => setReportOpen(true) }] : []),
    ];
  };

  /** Carrying the selection to a slot: the tile under the finger (data-slot-index), and the drop. */
  const slotUnder = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-slot-index]');
    if (!el) return null;
    const i = Number(el.dataset.slotIndex);
    return i < shown.length || (i === shown.length && i < cap) ? i : null; // a saved slot (replace) or the next free one (add)
  };
  const onCarry = (phase: 'start' | 'move' | 'end', x: number, y: number) => {
    if (!draft) return;
    if (phase === 'start') {
      navigator.vibrate?.(10); setCarry({ x, y, target: slotUnder(x, y) });
      // on a phone the slots sit below the fold: bring them up while the finger holds the selection
      document.querySelector('.tiles-slots')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    if (phase === 'move') {
      const edge = 72; // near the top or bottom edge, keep scrolling towards it
      if (y > window.innerHeight - edge) window.scrollBy(0, 14); else if (y < edge) window.scrollBy(0, -14);
      setCarry({ x, y, target: slotUnder(x, y) }); return;
    }
    const i = slotUnder(x, y); setCarry(null);
    if (i === null) return;
    try {
      if (i < shown.length) setSlots((all) => updateSlot(all, shown[i].id, draft));
      else setSlots((all) => addSlot(all, draft, undefined, cap));
      setDraft(null); setEditingId(null); navigator.vibrate?.(15);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div class={`app v2${shell.inShell ? ' framed' : ''}`} onDragOver={onDragOver} onDragLeave={() => setOver(false)} onDrop={onDrop}>
      <header class="top">
        <div class="logo"><span class="mark">T</span><b>Tonic</b></div>
        <div class="right"><span class="pill"><i /> Nothing is uploaded</span></div>
        {dec && (
          <div class="seg look top-look" role="group" aria-label="Waveform look">
            <button aria-pressed={look === 'simple'} onClick={() => chooseLook('simple')}>Simplified</button>
            <button aria-pressed={look === 'complex'} onClick={() => chooseLook('complex')} title={canUseComplicated(plan) ? 'Spectrum behind the waveform' : `Part of the ${COMPLICATED_MIN_PLAN[0].toUpperCase() + COMPLICATED_MIN_PLAN.slice(1)} plan and above`}>Complicated{!canUseComplicated(plan) && <span class="lock">Solo+</span>}</button>
          </div>
        )}
      </header>

      <main>
        {error && <div class="error" role="alert">{error}</div>}

        {!dec && (
          <section class={`home drop ${over ? 'over' : ''}`} aria-busy={decoding}>
            {!recLive && <div class="hero"><h1>What key is this?</h1><p>Play it, sing it, or drop a song. Tonic hears the key, the notes and the tempo, right here on your device.</p></div>}
            <Recorder hero onLive={setRecLive} onRecorded={loadRecording} onError={setError} onStart={() => setError(null)} disabled={decoding} label="Record with the microphone" />
            {!recLive && <>
              <div class="or" aria-hidden="true"><span>or</span></div>
              <button class="btn block" onClick={() => input.current?.click()} disabled={decoding}>{decoding ? 'Decoding…' : 'Choose an audio file'}</button>
              <p class="muted formats">WAV · MP3 · FLAC · OGG · up to 25 MB · {MAX_ANALYSIS_SECONDS} s per analysis · or drop a file anywhere</p>
            </>}
          </section>
        )}
        <input ref={input} type="file" hidden accept=".wav,.mp3,.flac,.ogg,audio/wav,audio/mpeg,audio/flac,audio/ogg" onChange={(e) => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />

        {dec && (
          <>
            <section class="audio select">
              <div class="sel-top">
                <div class="file"><b class="fname" title={dec.name}>{dec.name}</b><span class="muted">{fmtTime(dec.duration, 0)} · {dec.header.sampleRate ? `${(dec.header.sampleRate / 1000).toFixed(1)} kHz` : 'sample rate n/a'} · {dec.audio.numberOfChannels === 1 ? 'mono' : 'stereo'}</span></div>
                <div class="row gap center">
                  <Recorder onRecorded={loadRecording} onError={setError} onStart={() => { stop(); setError(null); }} disabled={decoding} />
                  <button class="btn sm" onClick={() => input.current?.click()}>New file</button>
                </div>
              </div>
              {lockNote && <p class="notice" role="status">The Complicated look (the spectrum behind the waveform, 4 selections and the Explorer) is part of the Solo plan and above. <a href="https://moshly.io/pricing" target={shell.hubLinkTarget} rel="noopener">See plans</a></p>}
              {spectroBusy && <p class="muted" role="status" aria-live="polite">Rendering the spectrum…</p>}
              <div class="wavecard">
                <Waveform audio={dec.audio} slots={shown} draft={draft} editingId={editingId} playhead={playhead} view={view} onView={setView} onDraft={(r) => { setDraft(r); if (!r) setEditingId(null); }} onSeek={(t) => { if (!playing) setPlayhead(t); }} onDoubleTap={doubleTap} onCarry={onCarry} viability={{ draft: draftViability, slots: slotViability }} look={look} spectro={spectro} />
                <div class="ruler" aria-hidden="true">{Array.from({ length: 5 }, (_, i) => <span key={i}>{fmtTime(view.start + ((view.end - view.start) * i) / 4, view.end - view.start < 20 ? 1 : 0)}</span>)}</div>
                <Overview min={dec.overview.min} max={dec.overview.max} duration={dec.duration} slots={shown} draft={draft} view={view} onView={setView} />
                <div class="wave-actions">
                  <button class="btn big-btn" onClick={play} aria-label={playing ? 'Stop' : 'Play'}><span aria-hidden="true">{playing ? '■' : '▶'}</span> {playing ? 'Stop' : draft ? 'Play selection' : 'Play'}</button>
                  {zoomLevel > 1.05
                    ? <button class="btn big-btn" onClick={() => setView({ start: 0, end: dec.duration })}>Fit whole file</button>
                    : <button class="btn big-btn" disabled={!draft} onClick={zoomToDraft}>Zoom to selection</button>}
                </div>
                <div class="wave-read muted"><span class="mono">{fmtTime(playhead)} / {fmtTime(dec.duration)}</span>{zoomLevel > 1.05 && <span>Zoom {zoomLevel.toFixed(1)}×</span>}</div>
              </div>
              <p class="muted hint">{draft ? 'Drag the round handles to adjust · drag the selection down onto a slot to save it' : 'Drag across the waveform to select a part · pinch to zoom'}</p>

              <div class="slots tiles-slots" style={{ '--n': cap }}>
                {Array.from({ length: cap }, (_, i) => {
                  const s = shown[i];
                  if (!s) {
                    const next = i === shown.length;
                    return next
                      ? <button class={`slot tile-btn save${carry?.target === i ? ' drop' : ''}`} key={i} data-slot-index={i} disabled={!draft || !!editingId} onClick={saveDraft} aria-label={`Save to slot ${i + 1}`}><span class="plus" aria-hidden="true">+</span><b>{draft && !editingId ? 'Drag the selection here' : `Slot ${i + 1}`}</b><span class="sub">{draft && !editingId ? `${fmtTime(draft.start)} – ${fmtTime(draft.end)}` : 'Select on the wave first'}</span></button>
                      : <div class="slot tile-btn empty" key={i} data-slot-index={i} aria-label={`Slot ${i + 1} is empty`}><b>Slot {i + 1}</b><span class="sub">empty</span></div>;
                  }
                  const active = editingId === s.id;
                  return (
                    <div class={`slot tile ${active ? 'active' : ''}${carry?.target === i ? ' drop' : ''}`} key={s.id} data-slot-index={i} style={{ '--c': `var(--tonic-slot-${(i % 4) + 1})` }}>
                      {!active && <button class="tile-main" onClick={() => editSlot(s)} aria-label={`Open ${s.name}`}><b><i class="dot" />{s.name}</b><span class="sub">{fmtTime(s.start)} – {fmtTime(s.end)}</span><span class="dur">{regionSeconds(s).toFixed(1)} s</span>{slotViability[i] != null && <span class="sub viab">Viability {Math.round(slotViability[i]! * 100)}%</span>}</button>}
                      {active && <>
                        <div class="tile-head"><b><i class="dot" />{s.name}</b><span class="sub">editing · {regionSeconds(draft ?? s).toFixed(1)} s</span></div>
                        <div class="tile-actions">
                          <button class="btn primary" onClick={() => void analyse(s, s.name)} disabled={!!busy}>Analyse</button>
                          <button class="btn" onClick={saveDraft} disabled={!draft}>Update</button>
                          <button class="btn" onClick={() => deleteSlot(s)}>Delete</button>
                        </div>
                      </>}
                    </div>
                  );
                })}
              </div>

              <div class="muted status">{draft ? <><b class="ink">{editingId ? 'Editing' : 'Selection'}</b> {fmtTime(draft.start)} – {fmtTime(draft.end)} · {regionSeconds(draft).toFixed(1)} s of {MAX_ANALYSIS_SECONDS} s{draftViability !== null && <> · <b class="ink viab" title="Chance that the key of this selection comes out right, from its sound and its length">viability {Math.round(draftViability * 100)}%</b></>}<div class="meter"><i style={{ width: `${(regionSeconds(draft) / MAX_ANALYSIS_SECONDS) * 100}%` }} /></div></> : 'No selection yet.'}</div>
              <div class="actions">
                <button class="btn primary block xl" disabled={!draft || !!busy} onClick={() => draft && void analyse(draft, editingId ? slots.find((s) => s.id === editingId)!.name : 'Selection')}>Analyse selection{draft ? ` · ${regionSeconds(draft).toFixed(0)} s` : ''}</button>
                <div class="actions-row">
                  <button class="btn big-btn" disabled={shown.length === 0 || !!busy} onClick={() => void analyseAll()} aria-label={`Analyse all saved (${shown.length})`}>All slots ({shown.length})</button>
                  <button class="btn big-btn" disabled={!!busy} onClick={() => void analyse(wholeRegion, dec.duration > MAX_ANALYSIS_SECONDS ? 'Whole file (first 60 s)' : 'Whole file')} aria-label={`Analyse whole file${dec.duration > MAX_ANALYSIS_SECONDS ? ' (first 60 s)' : ''}`}>Whole file</button>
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
          </>
        )}
      </main>
      <footer>Tonic · the Tonic Engine, on your device · A Moshly app</footer>
      {dec && !busy && !reportOpen && !carry && <RadialDial label="Tonic actions" items={dialItems()} />}
      {reportOpen && dec && <ReportSheet entries={entries} slots={shown} tab={tab} setTab={setTab} analyse={analyse} complex={look === 'complex'} onClose={() => setReportOpen(false)}
        busy={busy && { label: busy.label, text: STAGES[busy.stage], percent: Math.round(((Object.keys(STAGES).indexOf(busy.stage) + busy.fraction) / 5) * 100) }} />}
      {carry && draft && <div class="carry-ghost" style={{ left: `${carry.x}px`, top: `${carry.y}px` }} aria-hidden="true">{fmtTime(draft.start)} – {fmtTime(draft.end)}{carry.target !== null ? ` → ${carry.target < shown.length ? `replace ${shown[carry.target].name}` : `slot ${carry.target + 1}`}` : ''}</div>}
    </div>
  );
}
