import { describe, expect, it } from "vitest";
import { VariantPicker, pickVariantIndex } from "../src/app/seed-pick";

/**
 * M7 seed rotation: replaying the same word must not serve the same
 * variant twice in a row when several variants exist
 * (PRODUCT-EXPERIENCE: 重玩时选不同 seed), and the choice among the
 * remaining variants must be uniform — exclude the last index first,
 * then roll, so no variant gets a doubled conditional probability.
 */
describe("pickVariantIndex", () => {
  it("returns the plain uniform roll when there is no previous pick", () => {
    expect(pickVariantIndex(3, null, () => 0)).toBe(0);
    expect(pickVariantIndex(3, null, () => 0.5)).toBe(1);
    expect(pickVariantIndex(3, null, () => 0.999999)).toBe(2);
  });

  it("excludes the last index and maps the roll onto the rest in order", () => {
    // last = 1, count = 3: remaining candidates are [0, 2];
    // roll in [0, 0.5) -> 0, roll in [0.5, 1) -> 2.
    expect(pickVariantIndex(3, 1, () => 0)).toBe(0);
    expect(pickVariantIndex(3, 1, () => 0.499999)).toBe(0);
    expect(pickVariantIndex(3, 1, () => 0.5)).toBe(2);
    expect(pickVariantIndex(3, 1, () => 0.999999)).toBe(2);
    // last = 0: candidates [1, 2]
    expect(pickVariantIndex(3, 0, () => 0)).toBe(1);
    expect(pickVariantIndex(3, 0, () => 0.999999)).toBe(2);
    // last = 2: candidates [0, 1]
    expect(pickVariantIndex(3, 2, () => 0)).toBe(0);
    expect(pickVariantIndex(3, 2, () => 0.999999)).toBe(1);
  });

  it("never returns the last index, for every last index and roll bucket", () => {
    for (let last = 0; last < 3; last++) {
      for (const v of [0, 0.25, 0.499999, 0.5, 0.75, 0.999999]) {
        expect(pickVariantIndex(3, last, () => v)).not.toBe(last);
      }
    }
  });

  it("distributes uniformly over the remaining variants", () => {
    // Deterministic sweep of 1,000 evenly spaced rolls per last index:
    // each remaining variant must receive exactly half of the rolls.
    for (let last = 0; last < 3; last++) {
      const counts = [0, 0, 0];
      for (let i = 0; i < 1000; i++) {
        const idx = pickVariantIndex(3, last, () => i / 1000);
        counts[idx] = (counts[idx] ?? 0) + 1;
      }
      for (let idx = 0; idx < 3; idx++) {
        expect(counts[idx]).toBe(idx === last ? 0 : 500);
      }
    }
  });

  it("rng boundary values stay in range", () => {
    for (const v of [0, 0.333333, 0.333334, 0.666666, 0.666667, 0.999999]) {
      const i = pickVariantIndex(3, null, () => v);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(3);
    }
    expect(pickVariantIndex(3, null, () => 0)).toBe(0);
    expect(pickVariantIndex(3, null, () => 0.999999)).toBe(2);
  });

  it("a single variant always returns 0", () => {
    expect(pickVariantIndex(1, null, () => 0)).toBe(0);
    expect(pickVariantIndex(1, 0, () => 0.999999)).toBe(0);
    expect(pickVariantIndex(1, 0, () => 0)).toBe(0);
  });

  it("an out-of-range last index behaves like no constraint", () => {
    expect(pickVariantIndex(2, 5, () => 0)).toBe(0);
    expect(pickVariantIndex(2, 5, () => 0.9)).toBe(1);
  });
});

describe("VariantPicker", () => {
  it("three seeds: consecutive picks for one word never repeat adjacently", () => {
    // Worst case: the rng insists on the same roll every time.
    for (const fixed of [0, 0.4, 0.999999]) {
      const p = new VariantPicker();
      let prev = -1;
      for (let i = 0; i < 30; i++) {
        const idx = p.pick("word-a", 3, () => fixed);
        expect(idx).not.toBe(prev);
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(3);
        prev = idx;
      }
    }
  });

  it("tracks words independently", () => {
    const picker = new VariantPicker();
    const rng = () => 0;
    expect(picker.pick("word-a", 3, rng)).toBe(0);
    // word-b has no history: the same roll is fine for a different word
    expect(picker.pick("word-b", 3, rng)).toBe(0);
    // word-a now excludes its own last pick (roll 0 -> first remaining = 1)
    expect(picker.pick("word-a", 3, rng)).toBe(1);
    expect(picker.pick("word-b", 3, rng)).toBe(1);
  });

  it("a word with one variant always gets index 0", () => {
    const picker = new VariantPicker();
    for (let i = 0; i < 5; i++) {
      expect(picker.pick("solo", 1, () => 0.7)).toBe(0);
    }
  });
});
