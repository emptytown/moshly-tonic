/** Chord names as written by Spark or by Tonic, folded to major / minor triads. */
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** Spark / lead-sheet chord name -> major or minor triad id, e.g. "F#m7" -> "6m", "G5" -> "7", "Edim" -> "4m", "Bb" -> "10". */
export function triadId(name: string): string | null {
  const m = /^([A-G])([#b♯♭]?)(.*)$/.exec(name.trim());
  if (!m) return null;
  let r = PC[m[1]]; if (m[2] === '#' || m[2] === '♯') r++; if (m[2] === 'b' || m[2] === '♭') r--;
  const q = m[3];
  const minor = /^(m(?!aj)|min|dim|°)/.test(q);
  return `${(r + 12) % 12}${minor ? 'm' : ''}`;
}
