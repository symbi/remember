/**
 * Variant (seed) selection for starting a game (M7).
 *
 * PRODUCT-EXPERIENCE asks for a different seed when a word is replayed.
 * With three variants per word, plain uniform random repeats the
 * previous variant 1/3 of the time. This picker remembers the last
 * index used per word (in memory only — persisting it across reloads
 * would need a save-schema change, deliberately out of scope for M7)
 * and chooses uniformly among the *other* variants:
 *
 * - first pick for a word (or no valid last index): uniform over all;
 * - later picks: uniform over all variants except the last one, so
 *   adjacent plays of one word always differ AND every remaining
 *   variant is equally likely (excluding-then-rolling avoids the
 *   conditional-probability skew of roll-then-shift);
 * - a word with a single variant always yields index 0.
 */

/**
 * Pick a variant index in [0, count). When `lastIndex` is valid, the
 * result is uniform over the count-1 indices other than `lastIndex`
 * (roll in [0, count-1), then skip over the excluded slot).
 */
export function pickVariantIndex(
  count: number,
  lastIndex: number | null,
  rng: () => number,
): number {
  if (count <= 1) return 0;
  if (lastIndex === null || lastIndex < 0 || lastIndex >= count) {
    return Math.min(count - 1, Math.floor(rng() * count));
  }
  const roll = Math.floor(rng() * (count - 1));
  return roll < lastIndex ? roll : roll + 1;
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
