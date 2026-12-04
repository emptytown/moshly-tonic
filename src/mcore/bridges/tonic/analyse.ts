import { classifyMaterial } from '../../core/classify';
import { addSevenths, estimateChordsInKey, progressionOf } from '../../core/chords';
import { CONFORMAL_Q, CONFORMAL_Q_BY_MODE } from '../../core/conformal';
import { bassCoverage, meanChroma, MIN_BASS_COVERAGE, normalise, windowChromas } from '../../core/pitch';
import { loudnessProfile, truePeakDb } from '../../core/loudness';
import { estimateTempo, loopTempo } from '../../core/tempo';
import { trackNotes } from '../../core/bass';
import { extractChromaOwn, type OwnChromaOptions } from '../../core/chroma';
import { stepsOf } from '../../core/function';
import { DEFAULT_KEY_OPTIONS, estimateKey, keyPath, type KeyOptions } from '../../core/key';
import type { AnalysisInput, AnalysisResult, ProgressFn } from './types';
import {
  NOTE_NAMES, camelotCode, camelotCompatible, compatibleScales, keyName, outOfScaleNotes, scaleById, suggestByGoal, transpositions,
} from '../../core/theory';

const db = (x: number) => (x > 1e-9 ? 20 * Math.log10(x) : -180);

/** Key settings for this engine's chroma (Krumhansl profiles, square-root compression), and its conformal quantile. */
export const OWN_KEY_OPTIONS: KeyOptions = { ...DEFAULT_KEY_OPTIONS, profiles: ['krumhansl'], compress: 0.5, conformalQ: CONFORMAL_Q.own, conformalQByMode: CONFORMAL_Q_BY_MODE.own, leadingTone: 0.16 };

export interface AnalyseOptions {
  /** Also return the notes in Hz (trackNotes): a tuner's view of the lowest clear line, for apps that want it. */
  notes?: boolean;
  /** Name chord sevenths (experimental, off: see addSevenths). */
  sevenths?: boolean;
  /** Longest stretch analysed, seconds (the app's plan limit). */
  maxSeconds?: number;
  /** Options for the own chroma front-end (experiments; the defaults are what ships). */
  ownChroma?: Partial<OwnChromaOptions>;
  /** Key-model overrides (experiments; the defaults are what ships). */
  key?: Partial<KeyOptions>;
}

/** Name and version of this engine, written into every result. Bump the version when results change. */
export const ENGINE = { name: 'mcore', version: '1.4.0' } as const;

/**
 * The whole analysis of one region: key (with its prediction set and harmonic function), scales, tempo, loudness, chords, material.
 * Pure: samples in, data out. Any sample rate from 8 kHz up.
 */
export function analyse(input: AnalysisInput, progress: ProgressFn = () => {}, opts: AnalyseOptions = {}): AnalysisResult {
  const MAX_ANALYSIS_SECONDS = opts.maxSeconds ?? 60;
  const t0 = Date.now();
  const warnings: string[] = [];
  const sr = input.sampleRate;
  if (!(sr >= 8000)) throw new Error(`Sample rate ${sr} Hz is too low to analyse (needs 8 kHz or more).`);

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
  const feats = extractChromaOwn(mono, sr, (f) => progress('spectrum', f), opts.ownChroma);
  const energy = feats.energy;
  const chromaFrames = feats.chroma;
  const centroidHz = feats.centroidHz;
  const weights = energy;
  const meanC = meanChroma(feats.chroma, weights);
  const chromaNorm = normalise(meanC);
  progress('spectrum', 1);

  /* ---- Key, scales, paths ---- */
  const winFrames = Math.max(1, Math.round(5 / feats.frameSeconds));
  const keyOptions: KeyOptions = { ...OWN_KEY_OPTIONS, ...opts.key };
  // No bass line (a voice or a solo instrument alone): its lowest notes are melody, not bass, and with no root motion the chord
  // order is not evidence either (on a held sung note the voice's own 5th harmonic reads as a major third). The notes alone decide.
  const hasBass = bassCoverage(feats.bass, weights) >= MIN_BASS_COVERAGE;
  const bassWins = hasBass ? windowChromas(feats.bass, weights, winFrames) : undefined;
  const key = estimateKey(meanC, 5, {
    bass: hasBass ? meanChroma(feats.bass, weights) : undefined,
    windows: windowChromas(feats.chroma, weights, winFrames),
    bassWindows: bassWins,
    tuningCents: feats.tuningCents,
    steps: hasBass ? stepsOf(estimateChordsInKey(chromaFrames, feats.frameSeconds, { tonic: 0, mode: 'major' }, { offKeyPenalty: 0 })) : undefined,
  }, keyOptions);
  {
    const kw = windowChromas(feats.chroma, weights, winFrames);
    const sections = keyPath(kw, winFrames * feats.frameSeconds, bassWins, keyOptions);
    if (sections.length > 1) { key.sections = sections.map((x) => ({ ...x, start: x.start + input.regionStart, end: Math.min(x.end, seconds) + input.regionStart })); warnings.push(`The key moves: ${sections.map((x) => x.key).join(' then ')}.`); }
  }
  const top = key.candidates[0];
  const topId = { tonic: top.tonic, mode: top.mode };
  const baseScale = scaleById(top.mode === 'major' ? 'major' : 'natural-minor');
  const compatible = compatibleScales(top.tonic, chromaNorm);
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
    const t = estimateTempo(mono, sr);
    bpm = t.bpm; bpmConfidence = t.confidence;
    if (bpm !== null && bpmConfidence < 0.3) tempoNote = 'Low confidence: the beat is weak or irregular.';
    // A whole file that is a loop cut to whole bars: its length and the onsets on the grid from the first sample give the tempo.
    const wholeFile = !truncated && Math.abs(input.regionStart) < 0.01 && Math.abs(seconds - input.fileDurationSeconds) < 0.05;
    const loop = wholeFile ? loopTempo(mono, sr) : null;
    if (loop) {
      bpm = loop.bpm; bpmConfidence = Math.min(1, loop.score / 0.5);
      tempoNote = `From the loop: ${loop.beats / 4} bar${loop.beats === 4 ? '' : 's'} of 4/4, the onsets on this grid from the start.`;
    }
  }
  progress('tempo', 1);

  /* ---- Loudness ---- */
  progress('loudness', 0);
  let lufs: number | null = null, profile: ReturnType<typeof loudnessProfile> | null = null, truePeak = db(peak);
  if (seconds >= 0.5 && peak >= 1e-4) {
    profile = loudnessProfile(left, right, sr);
    lufs = profile.integrated;
    if (lufs !== null && !(lufs > -70)) lufs = null;
    truePeak = Math.max(truePeakDb(left), truePeakDb(right));
  }
  progress('loudness', 1);

  /* ---- Chords, onsets, material ---- */
  progress('summary', 0);
  // Sevenths (addSevenths) stay off: on real songs the chroma does not separate a chord's seventh from melody notes well enough
  // (62 % found vs 25 % false at the best average setting; see docs/own-engine.md). Triads only until the front-end improves.
  const spans = opts.sevenths ? addSevenths(estimateChordsInKey(chromaFrames, feats.frameSeconds, topId), chromaFrames, feats.frameSeconds) : estimateChordsInKey(chromaFrames, feats.frameSeconds, topId);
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
  // A steady tone has no beat, but a periodicity can still be found in its small fluctuations: drop it when the envelope is flat and onsets are rare.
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
    engine: { name: ENGINE.name, version: ENGINE.version, analysisSampleRate: sr },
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
    tempo: { bpm: bpm === null ? null : Math.round(bpm * 10) / 10, confidence: bpmConfidence, alternatives: bpm ? [Math.round(bpm * 5) / 10, Math.round(bpm * 20) / 10] : [], note: tempoNote },
    levels: {
      integratedLufs: lufs, peakDbfs: db(peak), rmsDbfs, spectralCentroidHz: centroidHz,
      truePeakDbtp: truePeak, momentaryMaxLufs: profile?.momentaryMax ?? null, shortTermMaxLufs: profile?.shortTermMax ?? null,
      loudnessRangeLu: profile?.range ?? null,
    },
    chords: { progression: progressionOf(spans), spans, confidence: seconds > 0 ? covered / seconds : 0 },
    paths: {
      camelot: camelotCode(topId),
      compatible: camelotCompatible(topId).map((c) => ({ code: c.code, key: keyName(c.key), why: c.why })),
      transpositions: transpositions(topId),
    },
    chroma: chromaNorm,
    warnings,
    ...(opts.notes ? { notes: trackNotes(mono, sr) } : {}),
    analysisMs: Date.now() - t0,
  };
  progress('summary', 1);
  return result;
}
