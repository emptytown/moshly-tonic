/** Analysis windows (periodic form, for spectral analysis). */
export function hann(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

/** 4-term Blackman-Harris with -62 dB sidelobes (the same shape Essentia calls "blackmanharris62"). */
export function blackmanHarris62(n: number): Float64Array {
  const w = new Float64Array(n);
  const a0 = 0.44959, a1 = 0.49364, a2 = 0.05677;
  for (let i = 0; i < n; i++) { const x = (2 * Math.PI * i) / n; w[i] = a0 - a1 * Math.cos(x) + a2 * Math.cos(2 * x); }
  return w;
}
