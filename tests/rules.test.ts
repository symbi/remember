import { describe, expect, it } from "vitest";
import { createState, isBlocked, ray } from "../src/core/rules";
import { replay, solve } from "../src/core/solver";
import type { Level } from "../src/core/types";

function levelOf(arrows: Level["arrows"]): Level {
  return {
    wordId: "test",
    grid: { cols: 5, rows: 5, cell: 9 },
    seed: 0,
    arrows,
    solution: [],
  };
}

describe("ray", () => {
  it("runs from the cell past the head to the board edge", () => {
    const level = levelOf([
      {
        id: 0,
        cells: [
          [0, 0],
          [1, 0],
        ],
        dir: [1, 0],
      },
    ]);
    const arrow = level.arrows[0] as Level["arrows"][number];
    expect(ray(arrow, level.grid)).toEqual([
      [2, 0],
      [3, 0],
      [4, 0],
    ]);
  });
});

describe("isBlocked", () => {
  const blockedLevel = levelOf([
    {
      id: 0,
      cells: [
        [0, 0],
        [1, 0],
      ],
      dir: [1, 0],
    },
    {
      id: 1,
      cells: [
        [3, 0],
        [3, 1],
      ],
      dir: [0, 1],
    },
  ]);

  it("is blocked while another alive arrow sits on the ray", () => {
    const state = createState(blockedLevel);
    expect(isBlocked(state, 0)).toBe(true);
    expect(isBlocked(state, 1)).toBe(false);
  });

  it("becomes unblocked once the blocker is cleared", () => {
    const solution = solve(blockedLevel);
    expect(solution).toEqual([1, 0]);
    expect(replay(blockedLevel, solution ?? [])).toBe(true);
  });

  it("replay rejects a wrong order", () => {
    expect(replay(blockedLevel, [0, 1])).toBe(false);
  });
});

describe("solve on a dead level", () => {
  it("returns null when two arrows block each other", () => {
    const dead = levelOf([
      {
        id: 0,
        cells: [
          [0, 0],
          [1, 0],
        ],
        dir: [1, 0],
      },
      {
        id: 1,
        cells: [
          [3, 1],
          [3, 0],
        ],
        dir: [-1, 0],
      },
    ]);
    const state = createState(dead);
    expect(isBlocked(state, 0)).toBe(true);
    expect(isBlocked(state, 1)).toBe(true);
    expect(solve(dead)).toBeNull();
  });
});

describe("validateLevel", () => {
  it("reports overlapping cells and a wrong dir, and accepts a good level", async () => {
    const { validateLevel } = await import("../src/core/validate");
    const bad = levelOf([
      {
        id: 0,
        cells: [
          [0, 0],
          [1, 0],
        ],
        dir: [0, 1],
      },
      {
        id: 1,
        cells: [
          [1, 0],
          [1, 1],
        ],
        dir: [0, 1],
      },
    ]);
    const errors = validateLevel(bad);
    expect(errors.some((e) => e.includes("shared"))).toBe(true);
    expect(errors.some((e) => e.includes("dir"))).toBe(true);
    const good = levelOf([
      {
        id: 0,
        cells: [
          [0, 0],
          [1, 0],
        ],
        dir: [1, 0],
      },
      {
        id: 1,
        cells: [
          [3, 0],
          [3, 1],
        ],
        dir: [0, 1],
      },
    ]);
    good.solution = [1, 0];
    expect(validateLevel(good)).toEqual([]);
  });
});

describe("validateLevel solution requirement", () => {
  it("rejects a non-empty level whose solution is empty", async () => {
    const { validateLevel } = await import("../src/core/validate");
    const level = levelOf([
      {
        id: 0,
        cells: [
          [0, 0],
          [1, 0],
        ],
        dir: [1, 0],
      },
      {
        id: 1,
        cells: [
          [3, 0],
          [3, 1],
        ],
        dir: [0, 1],
      },
    ]);
    expect(level.solution).toEqual([]);
    const errors = validateLevel(level);
    expect(errors.some((e) => e.includes("solution"))).toBe(true);
  });
});
