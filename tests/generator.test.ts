import { describe, expect, it } from "vitest";
import { generateLevel } from "../src/core/generator";
import { cellKey, headCell, ray } from "../src/core/rules";
import { replay, solve } from "../src/core/solver";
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
  const seen = new Set<string>();
  for (const arrow of level.arrows) {
    const own = new Set<string>();
    arrow.cells.forEach(([x, y], i) => {
      expect(mask[y]?.[x], `arrow ${arrow.id} cell ${x},${y} in mask`).toBe(
        true,
      );
      const key = cellKey(x, y);
      expect(seen.has(key), `cell ${key} not shared by two arrows`).toBe(false);
      expect(own.has(key), `arrow ${arrow.id} does not self-intersect`).toBe(
        false,
      );
      seen.add(key);
      own.add(key);
      if (i > 0) {
        const prev = arrow.cells[i - 1] as [number, number];
        expect(Math.abs(x - prev[0]) + Math.abs(y - prev[1])).toBe(1);
      }
    });
    if (arrow.cells.length >= 2) {
      const last = arrow.cells[arrow.cells.length - 1] as [number, number];
      const prev = arrow.cells[arrow.cells.length - 2] as [number, number];
      expect(arrow.dir).toEqual([last[0] - prev[0], last[1] - prev[1]]);
    }
    const ownCells = new Set(arrow.cells.map(([x, y]) => cellKey(x, y)));
    for (const [x, y] of ray(arrow, level.grid)) {
      expect(
        ownCells.has(cellKey(x, y)),
        `arrow ${arrow.id} ray does not cross its own body`,
      ).toBe(false);
    }
    void headCell;
  }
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
