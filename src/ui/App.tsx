import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MAX_ANALYSIS_SECONDS, SLOTS_COMPLEX, SLOTS_SIMPLE } from '../analysis/constants';
import type { AnalysisResult, Stage } from '@emptytown/mcore/music';
import { decodeBuffer, decodeFile, extractParts, extractRegion, validateFile, type Decoded } from '../audio/decode';
import { cancelAnalysis, computeFeatures, isCancelled, runAnalysis } from '../audio/runner';
import type { ChromaFeatures } from '@emptytown/mcore/music';
import { selectionViability } from '@emptytown/mcore/music';
import {
  addSlot, clampRegion, excludedRegions, fingerprint, totalSeconds, fmtTime, labelText, loadSlots, regionSeconds, removeSlot, saveSlots, updateSlot, type Region, type Slot,
} from '../state/slots';
import { computeSpectrogram, type Spectrogram } from '@emptytown/mcore/music';
import { canUseComplicated, COMPLICATED_MIN_PLAN, getPlan, loadLook, saveLook, type Look, type Plan } from '../state/plan';
import { createMoshlyShell } from '../lib/moshlyShell';
import { engineText } from '../lib/engineText';
import { t } from '../lib/lang';
import { Explorer } from './Explorer';
import { Recorder } from './Recorder';
import { shareAudio } from '../audio/share';
import { HistorySheet, type HistoryStore } from './HistorySheet';
import { InputScreen } from './InputScreen';
import { PaidPopup, type PaidFeature } from './PaidPopup';
import { listScans, loadScan, openIndexedDb, saveScan, type HistoryDb, type Scan } from '../state/history';
import { Results } from './Results';
import { Icons, RoundButton } from './RoundButton';
import { Overview, Waveform, clampView, type View } from './Waveform';

/** Browshly (moshly.io/app?app=tonic): see src/lib/moshlyShell.ts. Outside the frame everything below does nothing. */
const shell = createMoshlyShell({ app: 'tonic' });

interface Entry { label: string; region: Region; result: AnalysisResult }
const STAGES: Record<Stage, string> = { 'loading-engine': t('Loading the analysis engine'), spectrum: t('Reading the spectrum'), tempo: t('Finding the tempo'), loudness: t('Measuring loudness'), summary: t('Summarising') };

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
  const [plan] = useState<Plan>(() => getPlan());
  const [look, setLook] = useState<Look>(() => loadLook(plan));
  useEffect(() => { if (canUseComplicated(plan)) setLook(loadLook(plan)); }, [plan]);
  // Browshly paints its bar in the app's colours.
  useEffect(() => { // the Browshly bar takes the app's colours; send them again when the skin's mode changes (light / dark)
    const send = () => shell.setTheme(shell.themeFromCss(document.body));
    send(); window.addEventListener('moshly:skin', send);
    return () => window.removeEventListener('moshly:skin', send);
  }, []);
  const [spectro, setSpectro] = useState<Spectrogram | null>(null);
  const [spectroBusy, setSpectroBusy] = useState(false);
  /** A paid feature tapped on a plan without it: the popup that explains it. */
  const [paid, setPaid] = useState<PaidFeature | null>(null);
  const [inputOpen, setInputOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  /** Scan history on this device (IndexedDB), and what is in it. */
  const [db, setDb] = useState<HistoryDb | null>(null);
  const [store, setStore] = useState<HistoryStore>('loading');
  const [scans, setScans] = useState<Scan[]>([]);
  const [audioKept, setAudioKept] = useState<Map<string, Blob>>(new Map());
  /** The loaded audio as it came (file or recording), the scan it belongs to, and whether that audio is already stored. */
  const srcBlob = useRef<Blob | null>(null);
  const scanId = useRef<string | null>(null);
  const audioStored = useRef(false);
  /** The open file was recorded here: there is no other copy, so it is kept before it is analysed. */
  const isTake = useRef(false);
  const [notKept, setNotKept] = useState(false);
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
  // Scan history: open the on-device store once, and keep the list (newest first) at hand for RECOVER.
  const refreshScans = async (d: HistoryDb | null = db) => {
    if (!d) return;
    try {
      const all = await listScans(d); setScans(all);
      const kept = new Map<string, Blob>(); // the audio itself, so Share can answer the tap at once
      for (const x of all) { const a = (await loadScan(d, x.id))?.audio; if (a) kept.set(x.id, a); }
      setAudioKept(kept); setStore('ready');
    } catch { setStore('blocked'); }
  };
  useEffect(() => { void openIndexedDb().then((d) => { setDb(d); if (d) void refreshScans(d); else setStore('blocked'); }); }, []);
  // Every result and slot change of the open file is saved to its scan (the audio once), a moment after it settles. A recording is
  // saved at once; a file you chose, when it has a result.
  useEffect(() => {
    if (!dec || !scanId.current || !(entries.length || isTake.current)) return;
    if (!db) { if (store === 'blocked') setNotKept(true); return; }
    const t = setTimeout(() => {
      const scan: Scan = { id: scanId.current!, at: Date.now(), fileName: dec.name, duration: dec.duration, fingerprint: storeKey, slots, entries };
      const audio = audioStored.current ? null : srcBlob.current;
      const still = () => scanId.current === scan.id; // another file may have been opened while this one was being written
      void saveScan(db, scan, audio).then((stored) => { if (still()) { audioStored.current = true; if (!stored) setNotKept(true); } return refreshScans(); })
        .catch(() => { if (still()) setNotKept(true); });
    }, 400);
    return () => clearTimeout(t);
  }, [db, store, dec, entries, slots]);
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
    if (l === 'complex' && !canUseComplicated(plan)) { setPaid('complex'); return; }
    setLook(l); saveLook(l);
  };

  async function load(file: File | undefined) {
    if (!file) return;
    setError(null);
    const problem = validateFile(file);
    if (problem) { setError(problem); return; }
    await ingest(() => decodeFile(file), file);
  }
  /** A take recorded in the app goes the same way as a dropped file. */
  async function loadRecording(blob: Blob, name: string) {
    setError(null);
    await ingest(async () => decodeBuffer(await blob.arrayBuffer(), name, blob.size), blob, undefined, true);
  }
  /** Decode, then show. `from` restores a recovered scan (its id, slots and results) instead of starting a new one. */
  async function ingest(decode: () => Promise<Decoded>, blob: Blob, from?: Scan, take = false) {
    stop(); setDecoding(true);
    const mine = ++ingestId.current;
    try {
      const d = await decode();
      if (mine !== ingestId.current) return; // a newer file was chosen while this one decoded
      stop(); // Play may have been pressed on the old file while this one decoded
      epoch.current++; cancelAnalysis(); setBusy(null);
      setDec(d); setSpectro(null); setSlots(from ? from.slots : loadSlots(fingerprint(d.name, d.size, d.duration))); setDraft(null); setEditingId(null);
      setEntries(from ? from.entries : []); setTab(from ? Math.max(0, from.entries.length - 1) : 0); setPlayhead(0); setView({ start: 0, end: d.duration });
      srcBlob.current = blob; scanId.current = from ? from.id : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`; audioStored.current = !!from;
      isTake.current = take; setNotKept(false); setReportNotice(null);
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

  /** Analyses one region, or several parts joined (Excluded); `parts` must be inside the file and at most 60 s in total. */
  async function analyse(region: Region, label: string, parts?: Region[]) {
    if (!dec || busy) return false;
    setError(null);
    const mine = epoch.current;
    try {
      setBusy({ label, stage: 'loading-engine', fraction: 0 });
      const r = parts ? region : clampRegion(region, dec.duration);
      const part = parts ? extractParts(dec.audio, parts) : extractRegion(dec.audio, r.start, r.end);
      const result = await runAnalysis(
        { ...part, fileName: dec.name, fileDurationSeconds: dec.duration, fileSampleRate: dec.header.sampleRate, fileChannels: dec.header.channels ?? dec.audio.numberOfChannels, regionStart: parts ? 0 : r.start },
        (stage, fraction) => setBusy({ label, stage, fraction }),
      );
      if (mine !== epoch.current) return false;
      setEntries((prev) => { const i = prev.findIndex((e) => e.label === label); const e = { label, region: r, result }; const next = i >= 0 ? prev.map((x, j) => (j === i ? e : x)) : [...prev, e]; setTab(i >= 0 ? i : next.length - 1); return next; });
      return true;
    } catch (e) { if (!isCancelled(e) && mine === epoch.current) setError(engineText(e instanceof Error ? e.message : String(e))); return false; }
    finally { if (mine === epoch.current) setBusy(null); }
  }
  const cancel = () => { epoch.current++; cancelAnalysis(); setBusy(null); };
  async function analyseAll() { for (const s of shown) { if (!(await analyse(s, `${s.name}`))) break; } }
  /** Excluded: everything outside the saved slots, joined (the first 60 s of it). The result's times run on the joined audio. */
  async function analyseExcluded() {
    if (!dec) return;
    const parts = excludedRegions(shown, dec.duration);
    if (parts.length) await analyse({ start: 0, end: totalSeconds(parts) }, 'Excluded', parts);
  }

  const saveDraft = () => {
    if (!draft) return;
    try {
      if (editingId) setSlots((s) => updateSlot(s, editingId, draft));
      else setSlots((s) => addSlot(s, draft, undefined, cap));
      setDraft(null); setEditingId(null);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const editSlot = (s: Slot) => { setDraft({ start: s.start, end: s.end }); setEditingId(s.id); };
  /** Zoom in or out by 2× around the selection, or the middle of what is on screen. */
  const zoomBy = (f: number) => {
    if (!dec) return;
    const span = Math.min(dec.duration, Math.max(0.5, (view.end - view.start) / f));
    const mid = draft && draft.start >= view.start && draft.end <= view.end ? (draft.start + draft.end) / 2 : (view.start + view.end) / 2;
    setView(clampView({ start: mid - span / 2, end: mid + span / 2 }, dec.duration));
  };
  const zoomToDraft = () => { if (!draft || !dec) return; const pad = Math.max(0.5, (draft.end - draft.start) * 0.15); setView(clampView({ start: draft.start - pad, end: draft.end + pad }, dec.duration)); };
  const deleteSlot = (s: Slot) => { setSlots((x) => removeSlot(x, s.id)); if (editingId === s.id) { setEditingId(null); setDraft(null); } };
  const zoomLevel = dec ? dec.duration / (view.end - view.start) : 1;
  const cap = look === 'complex' ? SLOTS_COMPLEX : SLOTS_SIMPLE;
  const shown = useMemo(() => slots.slice(0, cap), [slots, cap]);
  const slotViability = useMemo(() => shown.map((x) => (feats ? selectionViability(feats, x.start, x.end)?.viability ?? null : null)), [feats, shown]);
  const excludedSeconds = dec ? totalSeconds(excludedRegions(shown, dec.duration)) : 0;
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

  /** Back to the start screen; the scan stays in the history (RECOVER brings it back). */
  const resetAll = () => {
    stop(); epoch.current++; cancelAnalysis(); setBusy(null);
    setDec(null); setSpectro(null); setSlots([]); setDraft(null); setEditingId(null); setEntries([]); setTab(0); setReportNotice(null); scanId.current = null; srcBlob.current = null; isTake.current = false; setNotKept(false); setError(null);
  };
  /** A saved scan back on screen: with its audio when the browser kept it, else its results with a note. */
  const recover = async (s: Scan) => {
    setHistoryOpen(false);
    if (!db || (dec && s.id === scanId.current)) return; // already open
    const got = await loadScan(db, s.id).catch(() => null);
    if (!got) { setError(t('That scan is no longer on this device.')); void refreshScans(); return; }
    if (got.audio) { const blob = got.audio; await ingest(async () => decodeBuffer(await blob.arrayBuffer(), got.scan.fileName, blob.size), blob, got.scan); return; }
    if (!got.scan.entries.length) { setError(t('Your browser removed the audio of this recording, and it had not been analysed.')); return; }
    resetAll(); scanId.current = null;
    setSlots(got.scan.slots); setEntries(got.scan.entries); setTab(Math.max(0, got.scan.entries.length - 1));
    setReportNotice(t('Your browser removed the audio of this scan to free space. The results are here; load the file again to listen and select.'));
  };
  const share = (audio: Blob, name: string) => void shareAudio(audio, name).catch(() => { setHistoryOpen(false); setError(t('The recording could not be shared.')); });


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
        <div class="right"><span class="m-badge"><i /> {t('Nothing is uploaded')}</span></div>
      </header>

      <main>
        {error && <div class="error" role="alert">{error}</div>}

        {!dec && (
          <section class={`home drop ${over ? 'over' : ''}`} aria-busy={decoding}>
            {!recLive && <div class="hero"><h1 class="m-title">{t('What key is this?')}</h1><p>{t('Play it, sing it, or drop a song. Tonic hears the key, the notes and the tempo, right here on your device.')}</p></div>}
            <Recorder hero onLive={setRecLive} onRecorded={loadRecording} onError={setError} onStart={() => setError(null)} disabled={decoding} label={t('Record with the microphone')} />
            {!recLive && <>
              <div class="or" aria-hidden="true"><span>{t('or')}</span></div>
              <button class="btn block" onClick={() => input.current?.click()} disabled={decoding}>{decoding ? t('Decoding…') : t('Choose an audio file')}</button>
              <p class="muted formats">{t('WAV · MP3 · FLAC · OGG · up to 25 MB · {n} s per analysis · or drop a file anywhere', { n: MAX_ANALYSIS_SECONDS })}</p>
              <button class="btn block" onClick={() => setHistoryOpen(true)}>{t('Recover a scan')}</button>
            </>}
          </section>
        )}
        <input ref={input} type="file" hidden accept=".wav,.mp3,.flac,.ogg,audio/wav,audio/mpeg,audio/flac,audio/ogg" onChange={(e) => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />

        {dec && (
          <>
            <section class="audio select">
              <div class="sel-top">
                <div class="file"><b class="fname" title={dec.name}>{dec.name}</b><span class="muted">{fmtTime(dec.duration, 0)} · {dec.header.sampleRate ? `${(dec.header.sampleRate / 1000).toFixed(1)} kHz` : t('sample rate n/a')} · {dec.audio.numberOfChannels === 1 ? 'mono' : 'stereo'}</span></div>
                <div class="row gap center">
                  <RoundButton icon={Icons.newFile} label={t('New File')} ariaLabel={t('New file')} onClick={() => input.current?.click()} />
                  <RoundButton icon={Icons.share} label={t('Share')} ariaLabel={t('Share this recording')} onClick={() => { if (srcBlob.current) share(srcBlob.current, dec.name); }} />
                  <Recorder round onRecorded={loadRecording} onError={setError} onStart={() => { stop(); setError(null); }} disabled={decoding} />
                </div>
              </div>
              {notKept && <p class="notice" role="status">{t('This browser could not keep the audio, so it will be gone when you close Tonic. Tap Share to save it.')}</p>}
              <div class="seg look" role="group" aria-label={t('Waveform look')}>
            <button aria-pressed={look === 'simple'} onClick={() => chooseLook('simple')}>{t('Simplified')}</button>
            <button aria-pressed={look === 'complex'} class={canUseComplicated(plan) ? '' : 'locked'} aria-disabled={!canUseComplicated(plan) || undefined} onClick={() => chooseLook('complex')} title={canUseComplicated(plan) ? t('Spectrum behind the waveform') : t('A paid feature ({plan} plan and above)', { plan: COMPLICATED_MIN_PLAN })}>{t('Complicated')}</button>
          </div>
              <div class="complex-tools">
                {look === 'complex' && <button class="btn big-btn" onClick={() => setInputOpen(true)}>{t('Input · live')}</button>}
                <button class="btn big-btn" onClick={() => setHistoryOpen(true)}>{t('Recover a scan')}</button>
              </div>
              {spectroBusy && <p class="muted" role="status" aria-live="polite">{t('Rendering the spectrum…')}</p>}
              <div class="wavecard">
                <Waveform audio={dec.audio} slots={shown} draft={draft} editingId={editingId} playhead={playhead} view={view} onView={setView} onDraft={(r) => { setDraft(r); if (!r) setEditingId(null); }} onSeek={(t) => { if (!playing) setPlayhead(t); }} onDoubleTap={doubleTap} onCarry={onCarry} viability={{ draft: draftViability, slots: slotViability }} look={look} spectro={spectro} />
                <div class="ruler" aria-hidden="true">{Array.from({ length: 5 }, (_, i) => <span key={i}>{fmtTime(view.start + ((view.end - view.start) * i) / 4, view.end - view.start < 20 ? 1 : 0)}</span>)}</div>
                <Overview min={dec.overview.min} max={dec.overview.max} duration={dec.duration} slots={shown} draft={draft} view={view} onView={setView} />
                <div class="wave-actions round">
                  <RoundButton icon={Icons.minus} label={t('Zoom out')} disabled={zoomLevel <= 1.05} onClick={() => zoomBy(0.5)} />
                  {zoomLevel > 1.05 || !draft
                    ? <RoundButton icon={Icons.fit} label={t('Fit')} ariaLabel={t('Fit whole file')} disabled={zoomLevel <= 1.05} onClick={() => setView({ start: 0, end: dec.duration })} />
                    : <RoundButton icon={Icons.fit} label={t('Fit')} ariaLabel={t('Zoom to selection')} onClick={zoomToDraft} />}
                  <RoundButton icon={Icons.plus} label={t('Zoom in')} disabled={dec.duration / zoomLevel <= 0.55} onClick={() => zoomBy(2)} />
                  <i class="rb-divider" aria-hidden="true" />
                  <RoundButton icon={playing ? Icons.stopFill : Icons.playFill} label={playing ? t('Stop') : t('Play')} ariaLabel={playing ? t('Stop') : t('Play')} tone="amber" onClick={play} />
                </div>
                <div class="wave-read muted"><span class="mono">{fmtTime(playhead)} / {fmtTime(dec.duration)}</span>{zoomLevel > 1.05 && <span>Zoom {zoomLevel.toFixed(1)}×</span>}</div>
              </div>
              <p class="muted hint">{draft ? t('Drag inside the selection to move it, or down onto a slot to save it · the round handles adjust its ends') : t('Drag across the waveform to select a part · pinch to zoom')}</p>

              <div class="slots tiles-slots" style={{ '--n': cap }}>
                {Array.from({ length: cap }, (_, i) => {
                  const s = shown[i];
                  if (!s) {
                    const next = i === shown.length;
                    return next
                      ? <button class={`slot tile-btn save${carry?.target === i ? ' drop' : ''}`} key={i} data-slot-index={i} disabled={!draft || !!editingId} onClick={saveDraft} aria-label={t('Save to slot {n}', { n: i + 1 })}><span class="plus" aria-hidden="true">+</span><b>{draft && !editingId ? t('Drag the selection here') : t('Slot {n}', { n: i + 1 })}</b><span class="sub">{draft && !editingId ? `${fmtTime(draft.start)} – ${fmtTime(draft.end)}` : t('Select on the wave first')}</span></button>
                      : <div class="slot tile-btn empty" key={i} data-slot-index={i} aria-label={t('Slot {n} is empty', { n: i + 1 })}><b>{t('Slot {n}', { n: i + 1 })}</b><span class="sub">{t('empty')}</span></div>;
                  }
                  const active = editingId === s.id;
                  return (
                    <div class={`slot tile ${active ? 'active' : ''}${carry?.target === i ? ' drop' : ''}`} key={s.id} data-slot-index={i} style={{ '--c': `var(--tonic-slot-${(i % 4) + 1})` }}>
                      <button class="tile-main" onClick={() => (active ? undefined : editSlot(s))} aria-label={active ? t('{name}, editing', { name: labelText(s.name) }) : t('Open {name}', { name: labelText(s.name) })} aria-current={active || undefined}>
                        <b><i class="dot" />{labelText(s.name)}</b>
                        <span class="sub">{active ? t('editing · {n} s', { n: regionSeconds(draft ?? s).toFixed(0) }) : `${fmtTime(s.start, 0)} – ${fmtTime(s.end, 0)} · ${regionSeconds(s).toFixed(0)} s`}</span>
                      </button>
                      <div class="tile-actions round">
                        <RoundButton icon={Icons.analyse} label={t('Analyse')} ariaLabel={t('Analyse {name}', { name: labelText(s.name) })} tone="accent" disabled={!!busy} onClick={() => void analyse(active && draft ? draft : s, s.name)} />
                        <RoundButton icon={Icons.update} label={t('Update')} ariaLabel={t('Update {name} with the selection', { name: labelText(s.name) })} tone="magenta" disabled={!draft || (!active && !!editingId)} onClick={() => { if (active) saveDraft(); else if (draft) { setSlots((x) => updateSlot(x, s.id, draft)); setDraft(null); } }} />
                        <RoundButton icon={Icons.trash} label={t('Delete')} ariaLabel={t('Delete {name}', { name: labelText(s.name) })} tone="red" onClick={() => deleteSlot(s)} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div class="muted status">{draft ? <><b class="ink">{editingId ? t('Editing') : t('Selection')}</b> {fmtTime(draft.start)} – {fmtTime(draft.end)} · {t('{n} s of {max} s', { n: regionSeconds(draft).toFixed(1), max: MAX_ANALYSIS_SECONDS })}{draftViability !== null && <> · <b class="ink viab" title={t('Chance that the key of this selection comes out right, from its sound and its length')}>{t('viability {n}%', { n: Math.round(draftViability * 100) })}</b></>}<div class="meter"><i style={{ width: `${(regionSeconds(draft) / MAX_ANALYSIS_SECONDS) * 100}%` }} /></div>{!editingId && <button class="btn sm clear-sel" onClick={() => setDraft(null)}>{t('Clear selection')}</button>}</> : t('No selection yet.')}</div>
              <section class="card whole" aria-labelledby="whole-title">
                <h3 id="whole-title">{t('Whole file analysis')}</h3>
                <p class="muted">{dec.duration > MAX_ANALYSIS_SECONDS ? t('Full file: the recording (first {n} s).', { n: MAX_ANALYSIS_SECONDS }) : t('Full file: the recording.')} {t('All selections: each saved slot. Excluded: everything outside the slots, joined.')}</p>
                <div class="whole-row">
                  <button class="btn primary" disabled={!!busy} onClick={() => void analyse(wholeRegion, dec.duration > MAX_ANALYSIS_SECONDS ? 'Whole file (first 60 s)' : 'Whole file')} aria-label={dec.duration > MAX_ANALYSIS_SECONDS ? t('Analyse whole file (first 60 s)') : t('Analyse whole file')}>{t('Full file')}</button>
                  <button class="btn" disabled={shown.length === 0 || !!busy} onClick={() => void analyseAll()} aria-label={t('Analyse all saved ({n})', { n: shown.length })}>{t('All selections')}</button>
                  <button class="btn" disabled={shown.length === 0 || excludedSeconds < 1 || !!busy} onClick={() => void analyseExcluded()} aria-label={t('Analyse what is outside the slots ({n} s)', { n: excludedSeconds.toFixed(0) })}>{t('Excluded')}</button>
                </div>
              </section>
              {busy && <div class="progress" role="status" aria-live="polite"><i style={{ width: `${Math.round(((Object.keys(STAGES).indexOf(busy.stage) + busy.fraction) / 5) * 100)}%` }} /><span>{labelText(busy.label)}: {STAGES[busy.stage]}…</span><button class="btn sm" onClick={cancel}>{t('Cancel')}</button></div>}
            </section>

          </>
        )}

        {entries.length > 0 && entries[tab] && (
          <>
            {reportNotice && <p class="notice" role="status">{reportNotice}</p>}
            <Results label={entries[tab].label} r={entries[tab].result} simple={look !== 'complex'} onLocked={() => chooseLook('complex')}
              tabs={entries.length > 1 ? <div class="res-tabs" role="tablist" aria-label={t('Results')}>{entries.map((e, i) => <button role="tab" aria-selected={i === tab} key={e.label} onClick={() => setTab(i)}>{labelText(e.label)}</button>)}</div> : null} />
            {look === 'complex' && <Explorer r={entries[tab].result} />}
            <button class={`btn primary more-look${look !== 'complex' && !canUseComplicated(plan) ? ' locked' : ''}`} aria-disabled={look !== 'complex' && !canUseComplicated(plan) || undefined}
              onClick={() => chooseLook(look === 'complex' ? 'simple' : 'complex')}>{look === 'complex' ? t('▸ More Simplified') : t('▸ More Complication')}</button>
          </>
        )}
      </main>
      <footer>{t('Tonic · MCore, on your device · A Moshly app')}</footer>
      {inputOpen && <InputScreen onClose={() => setInputOpen(false)} />}
      {historyOpen && <HistorySheet scans={scans} audioKept={audioKept} openId={dec ? scanId.current : null} store={store} onPick={(x) => void recover(x)} onShare={share} onClose={() => setHistoryOpen(false)} />}
      {paid && <PaidPopup feature={paid} plansUrl="https://moshly.io/pricing" linkTarget={shell.hubLinkTarget ?? "_blank"} signInUrl={shell.inShell ? undefined : 'https://moshly.io/app?app=tonic'} onClose={() => setPaid(null)} />}
      {carry && draft && <div class="carry-ghost" style={{ left: `${carry.x}px`, top: `${carry.y}px` }} aria-hidden="true">{fmtTime(draft.start)} – {fmtTime(draft.end)}{carry.target !== null ? ` → ${carry.target < shown.length ? t('replace {name}', { name: labelText(shown[carry.target].name) }) : t('slot {n}', { n: carry.target + 1 })}` : ''}</div>}
    </div>
  );
}
