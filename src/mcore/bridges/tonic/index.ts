/** MCore bridge for Tonic (a region of a file, analysed at once: key, tempo, chords, viability). Depends only on MCore's core. */
export { analyse, ENGINE, OWN_KEY_OPTIONS, type AnalyseOptions } from './analyse';
export { selectionViability, viabilityOf, regionKey, VIABILITY, VIABILITY_MIN_SECONDS } from './viability';
export type { AnalysisInput, AnalysisResult, Stage, ProgressFn } from './types';
