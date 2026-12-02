// REFERENCE ONLY, never shipped: the analysis as it ran with the third-party (AGPL) extractor, kept to compare our engine against.
// The shipped analysis is src/mcore/bridges/tonic/analyse.ts. Do not import this file from src/.
import { classifyMaterial } from '../../src/mcore/core/classify';
import { estimateChordsInKey, progressionOf } from '../../src/mcore/core/chords';
import { CONFORMAL_Q } from '../../src/mcore/core/conformal';
import { ANALYSIS_SAMPLE_RATE, MAX_ANALYSIS_SECONDS } from '../../src/analysis/constants';
import { meanChroma, normalise, windowChromas } from '../../src/mcore/core/pitch';
import { extractChromaFeatures } from './features';
import { extractChromaOwn, type OwnChromaOptions } from '../../src/mcore/core/chroma';
import { stepsOf } from '../../src/mcore/core/function';
import { DEFAULT_KEY_OPTIONS, estimateKey } from '../../src/mcore/core/key';
import type { AnalysisInput, AnalysisResult, ProgressFn } from '../../src/mcore/bridges/tonic/types';
import {
  NOTE_NAMES, camelotCode, camelotCompatible, compatibleScales, keyName, outOfScaleNotes, scaleById, suggestByGoal, transpositions,
} from '../../src/mcore/core/theory';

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

const db = (x: number) => (x > 1e-9 ? 20 * Math.log10(x) : -180);

export interface AnalyseOptions {
  /** Chroma front-end. 'essentia' is the shipped default; 'own' is our TypeScript engine (experimental, key calibration not refitted). */
  chroma?: 'essentia' | 'own';
  /** Options for the own chroma front-end (experiments; the defaults are what ships). */
  ownChroma?: Partial<OwnChromaOptions>;
}

export function analyse(E: EssentiaLike, input: AnalysisInput, progress: ProgressFn = () => {}, opts: AnalyseOptions = {}): AnalysisResult {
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

  /* ---- Spectrum, tuning, chroma (full and bass), centroid, energy envelope ---- */
  progress('spectrum', 0);
  const feats = opts.chroma === 'own' ? extractChromaOwn(mono, sr, (f) => progress('spectrum', f), opts.ownChroma) : extractChromaFeatures(E, mono, sr, (f) => progress('spectrum', f));
  const energy = feats.energy;
  const chromaFrames = feats.chroma;
  const centroidHz = feats.centroidHz;
  const weights = energy;
  const meanC = meanChroma(feats.chroma, weights);
  const chromaNorm = normalise(meanC);
  progress('spectrum', 1);

  /* ---- Key, scales, paths ---- */
  const winFrames = Math.max(1, Math.round(5 / feats.frameSeconds));
  const keyOptions = opts.chroma === 'own' ? { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl' as const], compress: 0.5, conformalQ: CONFORMAL_Q.own } : DEFAULT_KEY_OPTIONS;
  const key = estimateKey(meanC, 5, {
    bass: meanChroma(feats.bass, weights),
    windows: windowChromas(feats.chroma, weights, winFrames),
    bassWindows: windowChromas(feats.bass, weights, winFrames),
    tuningCents: feats.tuningCents,
    steps: stepsOf(estimateChordsInKey(chromaFrames, feats.frameSeconds, { tonic: 0, mode: 'major' }, { offKeyPenalty: 0 })),
  }, keyOptions);
  const top = key.candidates[0];
  const topId = { tonic: top.tonic, mode: top.mode };
  const baseScale = scaleById(top.mode === 'major' ? 'major' : 'natural-minor');
  const compatible = compatibleScales(top.tonic, chromaNorm, 0.9);
  if (key.function) warnings.push(`The order of the chords points to ${key.candidates[0].key}; the notes alone would say ${key.function.notesPrefer}. Treat it as a close call.`);
  else if (key.verdict === 'ambiguous') {
    warnings.push(key.family.confidence >= 0.8
      ? `The notes are clear (${key.family.keys[0]} / ${key.family.keys[1]} share them), but which of the two is the home key is a close call.`
      : 'The top candidates are too close to call. Treat the key as a short list, not an answer.');
  }

  /* ---- Tempo ---- */
  progress('tempo', 0);
  let bpm: number | null = null, bpmConfidence = 0, tempoNote: string | null = null;
  if (seconds < 3) tempoNote = 'Too short for a reliable tempo estimate (needs at least 3 s).';
  else if (peak >= 1e-4) {
    // The tempo is one number among many: if the rhythm engine fails, keep the key, chords and loudness.
    let sig: any, r: any;
    try {
      sig = E.arrayToVector(mono);
      r = E.RhythmExtractor2013(sig, 208, 'multifeature', 40);
      bpm = r.bpm > 0 && Number.isFinite(r.bpm) ? r.bpm : null;
      bpmConfidence = Number.isFinite(r.confidence) ? Math.max(0, Math.min(1, r.confidence / 3.5)) : 0;
      dispose(r.ticks, r.estimates, r.bpmIntervals);
    } catch { bpm = null; bpmConfidence = 0; tempoNote = 'The tempo could not be measured.'; }
    finally { dispose(sig, r); }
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
  const spans = estimateChordsInKey(chromaFrames, feats.frameSeconds, topId);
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
