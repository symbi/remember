/**
 * Variant (seed) selection for starting a game (M7).
 *
 * PRODUCT-EXPERIENCE asks for a different seed when a word is replayed.
 * With three variants per word, plain uniform random repeats the
 * previous variant 1/3 of the time. This picker keeps the uniform roll
 * but shifts to the next variant when the roll lands on the variant
 * the same word used last time, so adjacent plays of one word never
 * share a layout.
 *
 * State is in-memory only (one page session). Persisting the last
 * variant across reloads would need a save-schema change and is
 * deliberately out of scope (M7 task book §2/§9).
 */

/**
 * Pick a variant index in [0, count). When `lastIndex` is the index
 * used last time for this word and the roll repeats it, shift by one
 * (wrapping) so the result always differs. A single variant (or an
 * out-of-range last index) behaves like the plain roll.
 */
export function pickVariantIndex(
  count: number,
  lastIndex: number | null,
  rng: () => number,
): number {
  if (count <= 1) return 0;
  const roll = Math.floor(rng() * count);
  if (lastIndex === null || roll !== lastIndex) return roll;
  return (roll + 1) % count;
}

/** Remembers the last variant index per word for one page session. */
export class VariantPicker {
  private readonly lastByWord = new Map<string, number>();

  pick(wordId: string, count: number, rng: () => number): number {
    const index = pickVariantIndex(
      count,
      this.lastByWord.get(wordId) ?? null,
      rng,
    );
    if (count > 0) this.lastByWord.set(wordId, index);
    return index;
  }
}
