/** Fixed analysis rate. Essentia's rhythm extractor expects 44.1 kHz. */
export const ANALYSIS_SAMPLE_RATE = 44100;
/** Free-plan limits (see README "Limits"). */
export const MAX_ANALYSIS_SECONDS = 60;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Longest file we will decode: decoded PCM is ~21 MB per minute for stereo at 44.1 kHz. */
export const MAX_DECODE_SECONDS = 10 * 60;
export const ACCEPTED_EXTENSIONS = ['wav', 'mp3', 'flac', 'ogg'] as const;
export const MAX_SLOTS = 3;
export const FRAME_SIZE = 4096;
export const HOP_SIZE = 2048;
