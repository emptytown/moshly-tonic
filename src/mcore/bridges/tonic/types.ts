/**
 * The Tonic bridge's data: what Tonic hands to analyse() and what it gets back (schema tonic.result/1). Tonic's own shape,
 * so it lives in the bridge, not in MCore's core.
 */
import type { ChordSpan } from '../../core/chords';
import type { ClassifyResult } from '../../core/classify';
import type { KeyResult } from '../../core/key';
import type { NoteEvent } from '../../core/bass';
import type { GoalSuggestion, OutOfScaleNote, ScaleFit, Transposition } from '../../core/theory';

export interface AnalysisInput {
  /** Left and right channels of the region to analyse (same length). Mono files pass the same data twice. */
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  fileName: string;
  /** Duration of the whole file, seconds. */
  fileDurationSeconds: number;
  /** Sample rate and channel count as stored in the file, when they could be read from its header. */
  fileSampleRate: number | null;
  fileChannels: number;
  /** Region of the file this audio came from, seconds. */
  regionStart: number;
}

export interface AnalysisResult {
  schema: 'tonic.result/1';
  engine: { name: string; version: string; analysisSampleRate: number };
  file: { name: string; durationSeconds: number; sampleRate: number | null; channels: number };
  region: { start: number; end: number; seconds: number; truncatedTo60s: boolean };
  material: ClassifyResult;
  key: KeyResult & { tonic: string; mode: 'major' | 'minor' };
  scales: { compatible: ScaleFit[]; byGoal: GoalSuggestion[]; disclaimer: string };
  outOfScale: { scale: string; notes: OutOfScaleNote[] };
  /** Notes of the lowest clear line in Hz and cents (a tuner's view); present when the analysis was asked for them. */
  notes?: NoteEvent[];
  tempo: { bpm: number | null; confidence: number; alternatives: number[]; note: string | null };
  levels: {
    integratedLufs: number | null; peakDbfs: number; rmsDbfs: number; spectralCentroidHz: number;
    /** EBU R128 extras (MCore 1.2; absent in older saved scans). True peak dBTP (4x oversampled), the loudest 400 ms and 3 s, and the loudness range (LRA, LU). */
    truePeakDbtp?: number; momentaryMaxLufs?: number | null; shortTermMaxLufs?: number | null; loudnessRangeLu?: number | null;
  };
  chords: { progression: string[]; spans: ChordSpan[]; confidence: number };
  paths: { camelot: string; compatible: { code: string; key: string; why: string }[]; transpositions: Transposition[] };
  chroma: number[];
  warnings: string[];
  analysisMs: number;
}

export type Stage = 'loading-engine' | 'spectrum' | 'tempo' | 'loudness' | 'summary';
export type ProgressFn = (stage: Stage, fraction: number) => void;
