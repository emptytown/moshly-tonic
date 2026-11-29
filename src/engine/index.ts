/**
 * Tonic Engine: the audio and music analysis of Tonic, as a library any Moshly app can reuse.
 *
 * What it is: plain TypeScript, no dependencies, no DOM, no network, no storage, no UI framework; deterministic (same samples in,
 * same numbers out). It runs in a browser tab, a Web Worker or Node. What it is not: a decoder or a player. The app hands it
 * mono Float32Array samples (use any decoder) and gets numbers back. See ./README.md for the contract.
 *
 * Reuse by copying this folder (`src/engine/`) whole; nothing outside it is needed. `tests/unit/engine-boundary.test.ts` keeps it so.
 */

// the whole analysis of a region
export { analyse, ENGINE, OWN_KEY_OPTIONS, type AnalyseOptions } from './analyse';
export { trackBass, trackNotes, bassBand, yinFrame, DEFAULT_BASS, type BassOptions, type BassFrame, type NoteEvent } from './bass';
export { estimateTempo, onsetEnvelope, DEFAULT_TEMPO, type TempoOptions, type TempoResult } from './tempo';

// signal processing
export { FFT } from './fft';
export { hann, blackmanHarris62 } from './window';
export { integratedLoudness, kWeighting } from './loudness';
export { spectralCentroid, spectralPeaks, type Peak } from './spectral';
export { computeSpectrogram, spectrogramPixels, bandBins, type Spectrogram } from './spectrogram';

// pitch: chroma front-end (spectral peaks explained by their fundamentals) and the tools around it
export { extractChromaOwn, explainFrame, DEFAULT_OWN_CHROMA, stiffnessAt, type OwnChromaOptions } from './chroma';
export { estimateTuningCents, tunedC4, meanChroma, windowChromas, normalise, C4_HZ, type PeakFrame } from './pitch';
export type { ChromaFeatures } from './types';

// music theory and analysis
export * from './theory';
export { rankKeys, estimateKey, DEFAULT_KEY_OPTIONS, CLEAR_CONFIDENCE, DISAGREEMENT_CAP, type KeyOptions, type KeyResult, type KeyCandidate, type KeyEvidence } from './key';
export { estimateChords, estimateChordsInKey, progressionOf, keyVocabulary, DEFAULT_KEY_AWARE_CHORDS, type ChordSpan } from './chords';
export { functionScore, stepsOf, FUNCTION_LAMBDA, DEFAULT_FUNCTION_WEIGHTS, type Step } from './function';
export { conformalQuantile, predictionSet, CONFORMAL_LEVEL, CONFORMAL_Q } from './conformal';
export { confidenceOf, CALIBRATION, FAMILY_CALIBRATION } from './calibration';
export * from './classify';
export type * from './types';

// SPL (for "Pressure"): frequency weightings, sound levels, fractional-octave bands, band-lowering advice. Not certified; see ./spl/README.md
export { WeightingFilter, applyWeighting, analyticWeightingDb, analyticWeightingPower, WEIGHTING_POLES_HZ, type Weighting } from './spl/weighting';
export { TimeWeighting, RunningLeq, SlidingLeq, meanSquare, leqDb, peakDb, powerToDb, dbToPower, dbfsToSpl, splToDbfs, calibrationOffsetFor, TAU_FAST, TAU_SLOW, FLOOR_DB } from './spl/levels';
export { fractionalOctaveBands, bandPowers, energyShares, OCTAVE_RATIO, type Band, type BandLevel, type BandOptions, type BandFraction } from './spl/bands';
export { effectOfCut, effectOfCuts, cutNeeded, maxDropOf, planCuts, type BandCut, type CutPlan } from './spl/advice';

// Measurement: dual-channel FFT for sound-system alignment (reference vs microphone). See ./measure/README.md
export { crossSpectra, h1, h2, coherence, transferFunction, wrapPhase, unwrapPhase, type SpectraOptions, type CrossSpectra, type Complex, type TransferFunction } from './measure/spectra';
export { gccPhat, phaseSlopeDelay, type DelayEstimate, type GccPhatOptions, type GccPhatResult, type PhaseSlopeOptions, type PhaseSlopeResult } from './measure/delay';
export { logSweep, deconvolve, convolve, harmonicLeadSeconds, irFromTransfer, type LogSweep, type SweepOptions, type SweepImpulse, type IrFromTransferOptions } from './measure/impulse';
export { smoothPower, smoothComplex, type OctaveFraction } from './measure/smoothing';
export { minimumPhase, excessPhase, groupDelay, splitEqable, type PhaseParts, type EqSplit, type EqSplitOptions } from './measure/phase';
export { selectionViability, viabilityOf, regionKey, VIABILITY, VIABILITY_MIN_SECONDS } from './viability';
