/**
 * Seeded pseudo-random number generation (mulberry32).
 * Deterministic: the same seed always produces the same sequence.
 * Core code must use this instead of the unseeded global random source.
 */

export type Rng = () => number;

/** Create a mulberry32 RNG from a 32-bit seed. Each call returns [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [0, maxExclusive). */
export function intBelow(rng: Rng, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

/** Integer in [minInclusive, maxInclusive]. */
export function intInRange(
  rng: Rng,
  minInclusive: number,
  maxInclusive: number,
): number {
  return minInclusive + intBelow(rng, maxInclusive - minInclusive + 1);
}

/** Pick one element of a non-empty array. */
export function pick<T>(rng: Rng, items: readonly T[]): T {
  const item = items[intBelow(rng, items.length)];
  if (item === undefined) throw new Error("pick from empty array");
  return item;
}

/** Return a shuffled copy of the array (Fisher-Yates, driven by rng). */
export function shuffled<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = intBelow(rng, i + 1);
    const a = out[i] as T;
    const b = out[j] as T;
    out[i] = b;
    out[j] = a;
  }
  return out;
}
