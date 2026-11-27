import { classifyMaterial } from './classify';
import { estimateChords, progressionOf } from './chords';
import { ANALYSIS_SAMPLE_RATE, FRAME_SIZE, HOP_SIZE, MAX_ANALYSIS_SECONDS } from './constants';
import { estimateKey } from './key';
import type { AnalysisInput, AnalysisResult, ProgressFn } from './types';
import {
  NOTE_NAMES, camelotCode, camelotCompatible, compatibleScales, keyName, outOfScaleNotes, scaleById, suggestByGoal, transpositions,
} from './theory';

/** The slice of the essentia.js API we use. Injected so the same code runs in the worker and in Node tests. */
export interface EssentiaLike {
  version: string;
  arrayToVector(a: Float32Array): any;
  vectorToArray(v: any): Float32Array;
  Windowing(frame: any, normalized?: boolean, size?: number, type?: string): any;
  Spectrum(frame: any, size?: number): any;
  SpectralPeaks(spectrum: any, magnitudeThreshold?: number, maxFrequency?: number, maxPeaks?: number, minFrequency?: number, orderBy?: string, sampleRate?: number): any;
  HPCP(frequencies: any, magnitudes: any, bandPreset?: boolean, bandSplitFrequency?: number, harmonics?: number, maxFrequency?: number, maxShifted?: boolean, minFrequency?: number, nonLinear?: boolean, normalized?: string, referenceFrequency?: number, sampleRate?: number, size?: number): any;
  RhythmExtractor2013(signal: any, maxTempo?: number, method?: string, minTempo?: number): any;
  LoudnessEBUR128(left: any, right: any, hopSize?: number, sampleRate?: number, startAtZero?: boolean): any;
}

/** Disposes an Emscripten vector or result bag; essentia.js leaks WASM memory otherwise. */
const dispose = (...xs: any[]) => { for (const x of xs) { try { x?.delete?.(); } catch { /* already freed */ } } };

const C4 = 261.6255653005986; // HPCP bin 0 = C
const db = (x: number) => (x > 1e-9 ? 20 * Math.log10(x) : -180);

export function analyse(E: EssentiaLike, input: AnalysisInput, progress: ProgressFn = () => {}): AnalysisResult {
  const t0 = Date.now();
  const warnings: string[] = [];
  const sr = input.sampleRate;
  if (sr !== ANALYSIS_SAMPLE_RATE) throw new Error(`Expected ${ANALYSIS_SAMPLE_RATE} Hz audio, got ${sr} Hz`);

  const maxSamples = MAX_ANALYSIS_SECONDS * sr;
  let truncated = false;
  let left = input.left, right = input.right;
  if (left.length > maxSamples) {
    left = left.subarray(0, maxSamples); right = right.subarray(0, maxSamples); truncated = true;
    warnings.push(`Region longer than ${MAX_ANALYSIS_SECONDS} s: only the first ${MAX_ANALYSIS_SECONDS} s were analysed.`);
  }
  const n = left.length;
  const seconds = n / sr;
  if (seconds < 0.25) throw new Error('Selection is too short to analyse (minimum 0.25 s).');

  const mono = new Float32Array(n);
  let peak = 0, sumSq = 0;
  for (let i = 0; i < n; i++) {
    const m = (left[i] + right[i]) * 0.5;
    mono[i] = m; sumSq += m * m;
    const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (a > peak) peak = a;
  }
  const rmsDbfs = db(Math.sqrt(sumSq / n));
  if (peak < 1e-4) warnings.push('The selection is almost silent; results are unreliable.');

  /* ---- Spectrum, chroma, centroid, energy envelope ---- */
  progress('spectrum', 0);
  const bins = FRAME_SIZE / 2 + 1;
  const chromaSum = new Float64Array(12);
  const chromaFrames: Float32Array[] = [];
  const energy: number[] = [];
  let centroidNum = 0, centroidDen = 0;
  const frames = Math.max(1, Math.floor((n - FRAME_SIZE) / HOP_SIZE) + 1);
  const frame = new Float32Array(FRAME_SIZE);
  for (let f = 0; f < frames; f++) {
    const off = f * HOP_SIZE;
    if (off + FRAME_SIZE <= n) frame.set(mono.subarray(off, off + FRAME_SIZE));
    else { frame.fill(0); frame.set(mono.subarray(off)); }
    let e = 0;
    for (let i = 0; i < FRAME_SIZE; i++) e += frame[i] * frame[i];
    const rms = Math.sqrt(e / FRAME_SIZE);
    energy.push(rms);
    if (rms < 1e-4) { chromaFrames.push(new Float32Array(12)); continue; }

    const v = E.arrayToVector(frame);
    const w = E.Windowing(v, true, FRAME_SIZE, 'blackmanharris62');
    const s = E.Spectrum(w.frame);
    const spec = E.vectorToArray(s.spectrum);
    for (let k = 1; k < bins && k < spec.length; k++) { centroidNum += ((k * sr) / FRAME_SIZE) * spec[k] * rms; centroidDen += spec[k] * rms; }
    const p = E.SpectralPeaks(s.spectrum, 0.001, 5000, 60, 100, 'magnitude', sr);
    const h = E.HPCP(p.frequencies, p.magnitudes, true, 500, 0, 5000, false, 100, false, 'unitMax', C4, sr, 12);
    const pcp = E.vectorToArray(h.hpcp);
    const row = new Float32Array(12);
    for (let k = 0; k < 12; k++) { row[k] = pcp[k]; chromaSum[k] += pcp[k] * rms; }
    chromaFrames.push(row);
    dispose(v, w.frame, w, s.spectrum, s, p.frequencies, p.magnitudes, p, h.hpcp, h);
    if (f % 64 === 0) progress('spectrum', f / frames);
  }
  progress('spectrum', 1);
  const chroma = Array.from(chromaSum);
  const chromaTotal = chroma.reduce((a, b) => a + b, 0) || 1;
  const chromaNorm = chroma.map((x) => x / chromaTotal);
  const centroidHz = centroidDen > 0 ? centroidNum / centroidDen : 0;

  /* ---- Key, scales, paths ---- */
  const key = estimateKey(chromaNorm, 5);
  const top = key.candidates[0];
  const topId = { tonic: top.tonic, mode: top.mode };
  const baseScale = scaleById(top.mode === 'major' ? 'major' : 'natural-minor');
  const compatible = compatibleScales(top.tonic, chromaNorm, 0.9);
  if (key.verdict === 'ambiguous') warnings.push('The top two keys are too close to call. Treat the key as a short list, not an answer.');

  /* ---- Tempo ---- */
  progress('tempo', 0);
  let bpm: number | null = null, bpmConfidence = 0, tempoNote: string | null = null;
  if (seconds < 3) tempoNote = 'Too short for a reliable tempo estimate (needs at least 3 s).';
  else if (peak >= 1e-4) {
    const sig = E.arrayToVector(mono);
    const r = E.RhythmExtractor2013(sig, 208, 'multifeature', 40);
    bpm = r.bpm > 0 ? r.bpm : null;
    bpmConfidence = Math.max(0, Math.min(1, r.confidence / 3.5));
    dispose(sig, r.ticks, r.estimates, r.bpmIntervals, r);
    if (bpm !== null && bpmConfidence < 0.3) tempoNote = 'Low confidence: the beat is weak or irregular.';
  }
  progress('tempo', 1);

  /* ---- Loudness ---- */
  progress('loudness', 0);
  let lufs: number | null = null;
  if (seconds >= 0.5 && peak >= 1e-4) {
    try {
      const l = E.arrayToVector(left), r = E.arrayToVector(right);
      const o = E.LoudnessEBUR128(l, r, 0.1, sr, true);
      lufs = Number.isFinite(o.integratedLoudness) && o.integratedLoudness > -70 ? o.integratedLoudness : null;
      dispose(l, r, o.momentaryLoudness, o.shortTermLoudness, o);
    } catch { warnings.push('Integrated loudness could not be measured.'); }
  }
  progress('loudness', 1);

  /* ---- Chords, onsets, material ---- */
  progress('summary', 0);
  const frameSeconds = HOP_SIZE / sr;
  const spans = estimateChords(chromaFrames, frameSeconds);
  const covered = spans.filter((s) => s.chord !== 'N').reduce((a, s) => a + (s.end - s.start), 0);
  let onsets = 0;
  const meanE = energy.reduce((a, b) => a + b, 0) / Math.max(1, energy.length);
  const flux = energy.map((e, i) => (i === 0 ? 0 : Math.max(0, e - energy[i - 1])));
  const meanFlux = flux.reduce((a, b) => a + b, 0) / Math.max(1, flux.length);
  // An onset is a local peak of energy increase that is both well above average flux and at least 10 % of the mean level.
  const onsetThreshold = Math.max(meanFlux * 3, meanE * 0.1);
  for (let i = 1; i < flux.length - 1; i++) if (flux[i] > onsetThreshold && flux[i] >= flux[i - 1] && flux[i] > flux[i + 1]) onsets++;
  const third = Math.max(1, Math.floor(energy.length / 3));
  const head = energy.slice(0, third).reduce((a, b) => a + b, 0) / third;
  const tail = energy.slice(-third).reduce((a, b) => a + b, 0) / third;
  // A steady tone has no beat: essentia still returns a tempo, so drop it when the envelope is flat and onsets are rare.
  const cv = meanE > 0 ? Math.sqrt(energy.reduce((a, b) => a + (b - meanE) ** 2, 0) / Math.max(1, energy.length)) / meanE : 0;
  if (bpm !== null && onsets / seconds < 0.25 && cv < 0.15) {
    bpm = null; bpmConfidence = 0; tempoNote = 'No beat detected: the signal is steady.';
  }
  const material = classifyMaterial({
    durationSeconds: input.fileDurationSeconds,
    onsetRate: onsets / seconds,
    bpm,
    bpmConfidence,
    tailToHeadEnergy: head > 0 ? tail / head : 0,
  });

  const result: AnalysisResult = {
    schema: 'tonic.result/1',
    engine: { name: 'essentia.js', version: E.version, analysisSampleRate: ANALYSIS_SAMPLE_RATE },
    file: { name: input.fileName, durationSeconds: input.fileDurationSeconds, sampleRate: input.fileSampleRate, channels: input.fileChannels },
    region: { start: input.regionStart, end: input.regionStart + seconds, seconds, truncatedTo60s: truncated },
    material,
    key: { ...key, tonic: NOTE_NAMES[top.tonic], mode: top.mode },
    scales: {
      compatible,
      byGoal: suggestByGoal(topId),
      disclaimer: 'Suggestions by goal are stylistic conventions, not guarantees. Trust your ear.',
    },
    outOfScale: { scale: `${NOTE_NAMES[top.tonic]} ${baseScale.name}`, notes: outOfScaleNotes(top.tonic, baseScale, chromaNorm) },
    tempo: { bpm, confidence: bpmConfidence, alternatives: bpm ? [Math.round(bpm * 5) / 10, Math.round(bpm * 20) / 10] : [], note: tempoNote },
    levels: { integratedLufs: lufs, peakDbfs: db(peak), rmsDbfs, spectralCentroidHz: centroidHz },
    chords: { progression: progressionOf(spans), spans, confidence: seconds > 0 ? covered / seconds : 0 },
    paths: {
      camelot: camelotCode(topId),
      compatible: camelotCompatible(topId).map((c) => ({ code: c.code, key: keyName(c.key), why: c.why })),
      transpositions: transpositions(topId),
    },
    chroma: chromaNorm,
    warnings,
    analysisMs: Date.now() - t0,
  };
  progress('summary', 1);
  return result;
}
