import { describe, expect, it } from "vitest";
import { VariantPicker, pickVariantIndex } from "../src/app/seed-pick";

/**
 * M7 seed rotation: replaying the same word must not serve the same
 * variant twice in a row when several variants exist
 * (PRODUCT-EXPERIENCE: 重玩时选不同 seed).
 */
describe("pickVariantIndex", () => {
  it("returns the plain roll when there is no previous pick", () => {
    expect(pickVariantIndex(3, null, () => 0)).toBe(0);
    expect(pickVariantIndex(3, null, () => 0.5)).toBe(1);
    expect(pickVariantIndex(3, null, () => 0.999999)).toBe(2);
  });

  it("shifts to the next variant when the roll repeats the last one", () => {
    expect(pickVariantIndex(3, 0, () => 0)).toBe(1);
    expect(pickVariantIndex(3, 1, () => 0.5)).toBe(2);
    // wraps around at the top end
    expect(pickVariantIndex(3, 2, () => 0.999999)).toBe(0);
  });

  it("keeps a non-repeating roll unchanged", () => {
    expect(pickVariantIndex(3, 0, () => 0.5)).toBe(1);
    expect(pickVariantIndex(3, 2, () => 0)).toBe(0);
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
    const picker = new VariantPicker();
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
    expect(picker).toBeDefined();
  });

  it("tracks words independently", () => {
    const picker = new VariantPicker();
    const rng = () => 0;
    expect(picker.pick("word-a", 3, rng)).toBe(0);
    // word-b has no history: the same roll is fine for a different word
    expect(picker.pick("word-b", 3, rng)).toBe(0);
    // word-a now avoids its own last pick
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
