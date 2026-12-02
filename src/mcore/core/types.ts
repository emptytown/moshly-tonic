/** MCore core types shared by every bridge. */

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
