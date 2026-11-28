/** A plucked-string-like tone: weak fundamental, decaying harmonics, optional inharmonicity and noise. Deterministic. */
export function pluck(freq: number, seconds: number, sr: number, opts: { harmonics?: number; inharmonicity?: number; noise?: number; amp?: number; f1?: number } = {}): Float32Array {
  const { harmonics = 8, inharmonicity = 0, noise = 0, amp = 0.2, f1 = 0.3 } = opts;
  const n = Math.round(seconds * sr);
  const out = new Float32Array(n);
  for (let k = 1; k <= harmonics; k++) {
    const fk = freq * k * Math.sqrt(1 + inharmonicity * k * k);
    if (fk >= sr / 2) break;
    const a = (k === 1 ? f1 : 1) / k;
    for (let i = 0; i < n; i++) out[i] += a * Math.sin((2 * Math.PI * fk * i) / sr + k);
  }
  let seed = 12345;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    out[i] = out[i] * amp + noise * ((seed / 4294967296) * 2 - 1);
  }
  return out;
}

export const lastN = (x: Float32Array, n: number): Float32Array => { const r = new Float32Array(n); r.set(x.subarray(Math.max(0, x.length - n)), n - Math.min(n, x.length)); return r; };
