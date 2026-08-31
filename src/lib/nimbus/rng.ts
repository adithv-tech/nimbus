// ============================================================================
// Seeded pseudo-random generator (mulberry32)
// ============================================================================
//
// Tiny, fast, fully deterministic. The same seed always produces the same
// sequence, on any machine, with no wall-clock or crypto dependence. Used by
// the deterministic scenario generator and the headless evaluation engine so
// that a given ScenarioConfig always yields byte-identical simulation behaviour.
// ============================================================================

export type Rng = () => number;

/** Deterministic float generator in [0, 1). */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform float in [lo, hi). */
export function randRange(rng: Rng, lo: number, hi: number): number {
  return lo + rng() * (hi - lo);
}

/** Integer in [lo, hi] inclusive. */
export function randInt(rng: Rng, lo: number, hi: number): number {
  return Math.floor(lo + rng() * (hi - lo + 1));
}

/** Pick one element of a non-empty array. */
export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

/** Clamp helper used throughout the scenario/metric code. */
export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
