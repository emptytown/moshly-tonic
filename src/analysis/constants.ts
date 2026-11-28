/** Rate the app decodes to before analysis (the engine itself accepts any rate from 8 kHz). */
export const ANALYSIS_SAMPLE_RATE = 44100;
/** Free-plan limits (see README "Limits"). */
export const MAX_ANALYSIS_SECONDS = 60;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Longest file we will decode: decoded PCM is ~21 MB per minute for stereo at 44.1 kHz. */
export const MAX_DECODE_SECONDS = 10 * 60;
export const ACCEPTED_EXTENSIONS = ['wav', 'mp3', 'flac', 'ogg'] as const;
/** Saved selections per file: 2 in the Simplified look, 4 in the Complicated look (Solo plan and above). MAX_SLOTS is what may be stored. */
export const SLOTS_SIMPLE = 2;
export const SLOTS_COMPLEX = 4;
export const MAX_SLOTS = SLOTS_COMPLEX;
export const FRAME_SIZE = 4096;
export const HOP_SIZE = 2048;
