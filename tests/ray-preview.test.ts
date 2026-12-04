import { describe, expect, it } from "vitest";
import { generateLevel } from "../src/core/generator";
import {
  cellKey,
  clearArrow,
  createState,
  isBlocked,
  ray,
} from "../src/core/rules";
import type { Level } from "../src/core/types";
import { computeRayPreview } from "../src/render/ray-preview";

/**
 * The exit-ray preview must agree with the game's own collision
 * logic everywhere: it is drawn from the same ray() and occupancy
 * map as isBlocked(), and these tests pin that agreement.
 */

function fullMask(cols: number, rows: number): boolean[][] {
  return Array.from({ length: rows }, () => Array(cols).fill(true));
}

describe("computeRayPreview", () => {
  it("hand-built chain: clear, blocked by one, blocked behind two", () => {
    const level: Level = {
      wordId: "preview-test",
      grid: { cols: 10, rows: 3, cell: 9 },
      seed: 1,
      arrows: [
        {
          id: 0,
          cells: [
            [1, 1],
            [2, 1],
            [3, 1],
          ],
          dir: [1, 0],
        },
        {
          id: 1,
          cells: [
            [6, 1],
            [6, 2],
          ],
          dir: [0, 1],
        },
        {
          id: 2,
          cells: [
            [8, 1],
            [9, 1],
          ],
          dir: [1, 0],
        },
      ],
      solution: [1, 0, 2],
    };
    const state = createState(level);

    const p0 = computeRayPreview(state, 0);
    expect(p0?.blockedBy).toBe(1); // (6,1) is arrow 1's cell
    expect(p0?.cells).toEqual([
      [4, 1],
      [5, 1],
      [6, 1],
    ]);
    expect(isBlocked(state, 0)).toBe(true);

    const p2 = computeRayPreview(state, 2);
    expect(p2?.blockedBy).toBeNull(); // head is at the edge: no ray cells
    expect(p2?.cells).toEqual([]);
    expect(isBlocked(state, 2)).toBe(false);

    const p1 = computeRayPreview(state, 1);
    expect(p1?.blockedBy).toBeNull(); // (6,3) is off-board: clear
    expect(isBlocked(state, 1)).toBe(false);
  });

  it("agrees with isBlocked for every arrow of generated levels, in every direction", () => {
    const mask = fullMask(40, 36);
    for (const seed of [1, 7, 42, 99]) {
      const level = generateLevel({ mask, seed });
      const state = createState(level);
      for (const arrow of level.arrows) {
        const preview = computeRayPreview(state, arrow.id);
        expect(preview).not.toBeNull();
        if (preview === null) continue;
        // Core agreement: blocked exactly when isBlocked says so.
        expect(preview.blockedBy === null).toBe(!isBlocked(state, arrow.id));
        // Cells are a prefix of the real ray, ending at the blocker.
        const full = ray(arrow, level.grid);
        expect(preview.cells.length).toBeLessThanOrEqual(full.length);
        preview.cells.forEach((c, i) => expect(c).toEqual(full[i]));
        if (preview.blockedBy !== null) {
          const last = preview.cells[preview.cells.length - 1] as [
            number,
            number,
          ];
          expect(state.occupied.get(cellKey(last[0], last[1]))).toBe(
            preview.blockedBy,
          );
        } else {
          expect(preview.cells.length).toBe(full.length);
        }
      }
      // Agreement must also hold mid-game, not just on a fresh board.
      const mid = createState(level);
      const order = level.solution.slice(0, 10);
      for (const id of order) {
        clearArrow(mid, id);
      }
      for (const arrow of level.arrows) {
        if (!mid.alive.has(arrow.id)) {
          expect(computeRayPreview(mid, arrow.id)).toBeNull();
          continue;
        }
        const preview = computeRayPreview(mid, arrow.id);
        expect(preview?.blockedBy === null).toBe(!isBlocked(mid, arrow.id));
      }
    }
  });
});
