import { describe, expect, it } from "vitest";
import { generateLevel } from "../src/core/generator";
import { replay, solve } from "../src/core/solver";
import { validateLevel } from "../src/core/validate";
import type { Level } from "../src/core/types";

function rectMask(cols: number, rows: number): boolean[][] {
  return Array.from({ length: rows }, () => Array(cols).fill(true));
}

function plusMask(size: number): boolean[][] {
  const mid = Math.floor(size / 2);
  return Array.from({ length: size }, (_, y) =>
    Array.from(
      { length: size },
      (_, x) => Math.abs(x - mid) <= 1 || Math.abs(y - mid) <= 1,
    ),
  );
}

function sparseLinesMask(cols: number, rows: number): boolean[][] {
  return Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, () => y % 4 === 0),
  );
}

function expectValidLevel(level: Level, mask: boolean[][]): void {
  expect(validateLevel(level, mask)).toEqual([]);
}

describe("generateLevel solvability", () => {
  it("100 seeds on a rectangle mask are all solvable and replay clears", () => {
    const mask = rectMask(24, 18);
    for (let seed = 0; seed < 100; seed++) {
      const level = generateLevel({ mask, seed, params: { targetArrows: 40 } });
      expect(level.arrows.length, `seed ${seed} makes arrows`).toBeGreaterThan(
        20,
      );
      expect(solve(level), `seed ${seed} solvable`).not.toBeNull();
      expect(replay(level, level.solution), `seed ${seed} replay`).toBe(true);
      expectValidLevel(level, mask);
    }
  });

  it("plus-shaped and sparse-line masks are solvable too", () => {
    for (const mask of [plusMask(21), sparseLinesMask(30, 20)]) {
      for (let seed = 0; seed < 25; seed++) {
        const level = generateLevel({
          mask,
          seed,
          params: { targetArrows: 25 },
        });
        expect(level.arrows.length).toBeGreaterThan(5);
        expect(solve(level)).not.toBeNull();
        expect(replay(level, level.solution)).toBe(true);
        expectValidLevel(level, mask);
      }
    }
  });
});

describe("generateLevel determinism", () => {
  it("same mask + seed + params produce a byte-identical level", () => {
    const mask = plusMask(21);
    const a = generateLevel({ mask, seed: 42, params: { targetArrows: 25 } });
    const b = generateLevel({ mask, seed: 42, params: { targetArrows: 25 } });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const c = generateLevel({ mask, seed: 43, params: { targetArrows: 25 } });
    expect(JSON.stringify(c)).not.toBe(JSON.stringify(a));
  });
});

describe("generateLevel performance", () => {
  it("generates a 40x36 level with about 100 arrows within a few seconds", () => {
    const mask = rectMask(40, 36);
    const started = Date.now();
    const level = generateLevel({
      mask,
      seed: 7,
      params: { targetArrows: 100 },
    });
    const elapsed = Date.now() - started;
    expect(level.arrows.length).toBeGreaterThanOrEqual(80);
    expect(replay(level, level.solution)).toBe(true);
    expect(elapsed).toBeLessThan(5000);
  });
});
