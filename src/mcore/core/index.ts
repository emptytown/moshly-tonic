/**
 * MCore core: the one shared base of Moshly audio and music analysis (DSP, pitch, key, chords, tempo, loudness, SPL, measurement).
 * Plain TypeScript, no dependencies, no DOM, no network, no storage; deterministic. Imports nothing from outside core/.
 * App-specific needs live in bridges (../bridges/tonic, ../bridges/hz), which depend on core and never on each other.
 */

export { trackBass, trackNotes, bassBand, yinFrame, DEFAULT_BASS, type BassOptions, type BassFrame, type NoteEvent } from './bass';
export { estimateTempo, onsetEnvelope, loopTempo, attackEnvelope, LOOP_GRID_MIN, DEFAULT_TEMPO, type TempoOptions, type TempoResult, type LoopTempo } from './tempo';

// signal processing
export { FFT } from './fft';
export { hann, blackmanHarris62 } from './window';
export { integratedLoudness, kWeighting, loudnessProfile, truePeakDb, type LoudnessProfile } from './loudness';
export { oddPartialRatio, checkOctave } from './octave';
export { spectralCentroid, spectralPeaks, type Peak } from './spectral';
export { computeSpectrogram, spectrogramPixels, bandBins, type Spectrogram } from './spectrogram';

// pitch: chroma front-end (spectral peaks explained by their fundamentals) and the tools around it
export { extractChromaOwn, explainFrame, DEFAULT_OWN_CHROMA, stiffnessAt, type OwnChromaOptions } from './chroma';
export { estimateTuningCents, tunedC4, meanChroma, windowChromas, normalise, bassCoverage, MIN_BASS_COVERAGE, C4_HZ, type PeakFrame } from './pitch';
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
export { fractionalOctaveBands, bandPowers, energyShares, OCTAVE_RATIO, type Band, type BandLevel, type BandOptions, type BandFraction, bandsFromSpectrum, rtaBands, type RtaBand } from './spl/bands';
export { effectOfCut, effectOfCuts, cutNeeded, maxDropOf, planCuts, type BandCut, type CutPlan } from './spl/advice';

// Measurement: dual-channel FFT for sound-system alignment (reference vs microphone). See ./measure/README.md
export { crossSpectra, h1, h2, coherence, transferFunction, wrapPhase, unwrapPhase, type SpectraOptions, type CrossSpectra, type Complex, type TransferFunction } from './measure/spectra';
export { gccPhat, phaseSlopeDelay, type DelayEstimate, type GccPhatOptions, type GccPhatResult, type PhaseSlopeOptions, type PhaseSlopeResult } from './measure/delay';
export { logSweep, deconvolve, convolve, harmonicLeadSeconds, irFromTransfer, type LogSweep, type SweepOptions, type SweepImpulse, type IrFromTransferOptions } from './measure/impulse';
export { smoothPower, smoothComplex, type OctaveFraction } from './measure/smoothing';
export { minimumPhase, excessPhase, groupDelay, splitEqable, type PhaseParts, type EqSplit, type EqSplitOptions } from './measure/phase';

// Room acoustics: propagation physics and ISO 3382 parameters from an impulse response. See ./room/
export { speedOfSound, delayForDistance, distanceForDelay, roomModes, schroederFrequency, criticalDistance, airAbsorption, sabine, eyring, type RoomMode, type ModeKind } from './room/physics';
export { schroederDecay, roomParameters, roomParametersByOctave, octaveBandpass, onsetOf, ISO3382_OCTAVES, type DecayResult, type RoomParameters } from './room/decay';
