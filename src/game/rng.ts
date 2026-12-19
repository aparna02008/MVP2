/**
 * Deterministic 32-bit PRNG (Mulberry32) so `?seed=1` produces
 * identical starting positions and wandering paths every run.
 */
export function nextRand(state: { rngState: number }): number {
  let t = (state.rngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randRange(state: { rngState: number }, min: number, max: number): number {
  return min + nextRand(state) * (max - min);
}

export function parseSeedString(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const asNum = Number(trimmed);
  if (Number.isFinite(asNum)) {
    return (Math.floor(Math.abs(asNum)) % 0x7fffffff) || 1;
  }
  let hash = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 1;
}

export function createStatelessRng(seed: number): () => number {
  const box = { rngState: (seed >>> 0) || 1 };
  return () => nextRand(box);
}
