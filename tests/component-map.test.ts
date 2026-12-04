import { describe, expect, it } from "vitest";
import type { Arrow, Level } from "../src/core/types";
import {
  assignArrowsToComponents,
  completedComponentCells,
  completedComponentIndices,
  extendPartition,
  inkCellsOf,
  parseComponentsFile,
  type WordComponent,
} from "../src/render/component-map";

const COLS = 40;
const comp = (label: string, cells: number[]): WordComponent => ({
  char: "x",
  label,
  cells,
});
const arrow = (id: number, cells: Array<[number, number]>): Arrow =>
  ({ id, cells, dir: "R" }) as unknown as Arrow;
const level = (arrows: Arrow[]): Level =>
  ({ grid: { cols: COLS, rows: 36, cell: 9 }, arrows }) as unknown as Level;

describe("parseComponentsFile", () => {
  it("accepts a well-formed file and sorts cells", () => {
    const parsed = parseComponentsFile({
      wordId: "w",
      text: "t",
      components: [{ char: "a", label: "b", cells: [5, 2, 9] }],
    });
    expect(parsed.components[0]?.cells).toEqual([2, 5, 9]);
  });

  it("rejects malformed files", () => {
    expect(() => parseComponentsFile(null)).toThrow();
    expect(() => parseComponentsFile({ wordId: "w" })).toThrow();
    expect(() =>
      parseComponentsFile({
        wordId: "w",
        text: "t",
        components: [{ char: "a", label: "b", cells: [-1] }],
      }),
    ).toThrow();
    expect(() =>
      parseComponentsFile({ wordId: "w", text: "t", components: [] }),
    ).toThrow();
  });
});

describe("assignArrowsToComponents", () => {
  const components = [comp("left", [0, 1, 40]), comp("right", [2, 3, 42])];

  it("assigns by majority of body cells", () => {
    const lvl = level([
      arrow(1, [
        [0, 0],
        [1, 0],
        [2, 0],
      ]), // 2 left, 1 right -> left
      arrow(2, [
        [2, 0],
        [3, 0],
      ]), // right
    ]);
    const assignment = assignArrowsToComponents(components, lvl);
    expect(assignment.get(1)).toBe(0);
    expect(assignment.get(2)).toBe(1);
  });

  it("breaks ties by the earliest owned cell along the path", () => {
    const lvl = level([
      arrow(1, [
        [2, 0], // right first
        [0, 0], // then left: 1-1 tie -> right (earliest)
      ]),
    ]);
    expect(assignArrowsToComponents(components, lvl).get(1)).toBe(1);
  });

  it("leaves arrows with no owned cells unassigned", () => {
    const lvl = level([
      arrow(1, [
        [10, 10],
        [11, 10],
      ]),
    ]);
    expect(assignArrowsToComponents(components, lvl).has(1)).toBe(false);
  });
});

describe("completedComponentCells", () => {
  const components = [comp("left", [0, 1]), comp("right", [2, 3])];
  const arrows = [arrow(1, [[0, 0]]), arrow(2, [[1, 0]]), arrow(3, [[2, 0]])];
  const assignment = new Map([
    [1, 0],
    [2, 0],
    [3, 1],
  ]);

  it("is empty while every component still has live arrows", () => {
    expect(
      completedComponentCells(
        components,
        assignment,
        arrows,
        new Set([1, 2, 3]),
      ),
    ).toEqual([]);
  });

  it("lights a component only when ALL its arrows are cleared", () => {
    // Left has arrows 1,2: clearing only 1 must not light it.
    expect(
      completedComponentCells(components, assignment, arrows, new Set([2, 3])),
    ).toEqual([]);
    // Clearing both lights exactly the left cells, not the right ones.
    expect(
      completedComponentCells(components, assignment, arrows, new Set([3])),
    ).toEqual([0, 1]);
  });

  it("a component with no assigned arrows never completes", () => {
    const lonely = [comp("a", [0]), comp("b", [5])];
    const assignment2 = new Map([[1, 0]]);
    expect(
      completedComponentCells(
        lonely,
        assignment2,
        [arrow(1, [[0, 0]])],
        new Set(),
      ),
    ).toEqual([0]);
  });
});

describe("inkCellsOf", () => {
  it("flattens mask ink to indices", () => {
    expect(
      inkCellsOf([
        [true, false],
        [false, true],
      ]),
    ).toEqual([0, 3]);
  });
});

describe("completedComponentIndices", () => {
  it("mirrors the completed-cells result as indices", () => {
    const components = [comp("left", [0, 1]), comp("right", [2, 3])];
    const arrows = [arrow(1, [[0, 0]]), arrow(2, [[2, 0]])];
    const assignment = new Map([
      [1, 0],
      [2, 1],
    ]);
    expect(
      completedComponentIndices(components, assignment, arrows, new Set([2])),
    ).toEqual([0]);
  });
});

describe("extendPartition", () => {
  it("covers every board cell exactly once and keeps the seeds", () => {
    // 4x3 board; component A owns the left ink, B the right ink.
    const components = [comp("a", [0, 4]), comp("b", [3, 7])];
    const regions = extendPartition(components, 4, 3);
    const all = regions.flat().sort((x, y) => x - y);
    expect(all).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(regions[0]).toContain(0);
    expect(regions[0]).toContain(4);
    expect(regions[1]).toContain(3);
    expect(regions[1]).toContain(7);
    // The middle column boundary: cell 1 is nearer A, cell 2 nearer B.
    expect(regions[0]).toContain(1);
    expect(regions[1]).toContain(2);
  });
});
