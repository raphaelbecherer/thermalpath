export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** Linear map of x from [lo, hi] to [0, 1], clamped. */
export function normalize(x: number, lo: number, hi: number): number {
  if (hi === lo) return x >= hi ? 1 : 0;
  return clamp((x - lo) / (hi - lo), 0, 1);
}

export function finite(x: number | undefined | null): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}
