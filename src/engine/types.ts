import type { ChordSpan } from './chords';
import type { ClassifyResult } from './classify';
import type { KeyResult } from './key';
import type { GoalSuggestion, OutOfScaleNote, ScaleFit, Transposition } from './theory';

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
  notes?: import('./bass').NoteEvent[];
  tempo: { bpm: number | null; confidence: number; alternatives: number[]; note: string | null };
  levels: { integratedLufs: number | null; peakDbfs: number; rmsDbfs: number; spectralCentroidHz: number };
  chords: { progression: string[]; spans: ChordSpan[]; confidence: number };
  paths: { camelot: string; compatible: { code: string; key: string; why: string }[]; transpositions: Transposition[] };
  chroma: number[];
  warnings: string[];
  analysisMs: number;
}

export type Stage = 'loading-engine' | 'spectrum' | 'tempo' | 'loudness' | 'summary';
export type ProgressFn = (stage: Stage, fraction: number) => void;

export interface ChromaFeatures {
  frameSeconds: number;
  /** RMS per frame. */
  energy: number[];
  /** 12-bin chroma per frame, tuned to the recording (bin 0 = C). */
  chroma: Float32Array[];
  /** 12-bin chroma of the low register only (< BASS_MAX_HZ): where the roots of the chords live. */
  bass: Float32Array[];
  tuningCents: number;
  centroidHz: number;
}
