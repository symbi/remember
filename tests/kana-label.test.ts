import { describe, expect, it } from "vitest";
import { buildFlyPath, pointAt } from "../src/render/arrow-path";
import {
  contactTimeFraction,
  kanaHalfWidth,
  kanaLabelSpot,
  kanaLabelVisual,
  KANA_FADE_MS,
  KANA_FRACTION,
  sensesOf,
} from "../src/render/kana-label";
import type { Arrow } from "../src/core/types";

/**
 * Kana fly-through label geometry: the label must sit ON the exit
 * ray, ahead of the head, fully inside the board, and the head must
 * reach it mid-flight (not before it appears, not after it is gone).
 */

const GRID = { cols: 40, rows: 36, cell: 9 };
const BOARD_W = GRID.cols * GRID.cell;
const BOARD_H = GRID.rows * GRID.cell;
const HALF_W = kanaHalfWidth("かいしゃ"); // 4 kana
const HALF_H = 10;

function arrow(cells: Array<[number, number]>, dir: Arrow["dir"]): Arrow {
  return { id: 1, cells, dir };
}

const CASES: Array<{ name: string; a: Arrow }> = [
  {
    name: "right",
    a: arrow(
      [
        [10, 18],
        [11, 18],
        [12, 18],
      ],
      [1, 0],
    ),
  },
  {
    name: "left",
    a: arrow(
      [
        [30, 10],
        [29, 10],
        [28, 10],
      ],
      [-1, 0],
    ),
  },
  {
    name: "down",
    a: arrow(
      [
        [20, 8],
        [20, 9],
        [20, 10],
      ],
      [0, 1],
    ),
  },
  {
    name: "up",
    a: arrow(
      [
        [15, 28],
        [15, 27],
        [15, 26],
      ],
      [0, -1],
    ),
  },
];

describe("kanaLabelSpot", () => {
  for (const { name, a } of CASES) {
    it(`${name}: ahead of the head, on the ray, inside the board`, () => {
      const path = buildFlyPath(a, GRID);
      const spot = kanaLabelSpot(path, GRID, HALF_W, HALF_H);
      expect(spot).not.toBeNull();
      if (spot === null) return;
      const head = pointAt(path, path.bodyLength);
      // Ahead: contact happens strictly inside the flight.
      expect(spot.contactAdvance).toBeGreaterThan(0);
      expect(spot.contactAdvance).toBeLessThan(path.exitDistance);
      // On the ray line (mid-board arrows need no clamping): the
      // anchor equals the point at KANA_FRACTION of the travel.
      const expected = pointAt(
        path,
        path.bodyLength + path.exitDistance * KANA_FRACTION,
      );
      expect(spot.x).toBeCloseTo(expected[0], 6);
      expect(spot.y).toBeCloseTo(expected[1], 6);
      // The head really passes through the centre.
      const through = pointAt(path, path.bodyLength + spot.contactAdvance);
      expect(through[0]).toBeCloseTo(spot.x, 6);
      expect(through[1]).toBeCloseTo(spot.y, 6);
      expect(head).not.toEqual([spot.x, spot.y]);
    });
  }

  it("clamps the pill inside the board for an edge-hugging ray", () => {
    // Head on the top row flying right: the raw anchor y is the row
    // centre (4.5), too close to the edge for a 10px half-height.
    const a = arrow(
      [
        [10, 0],
        [11, 0],
        [12, 0],
      ],
      [1, 0],
    );
    const path = buildFlyPath(a, GRID);
    const spot = kanaLabelSpot(path, GRID, HALF_W, HALF_H);
    expect(spot).not.toBeNull();
    if (spot === null) return;
    expect(spot.y).toBeGreaterThanOrEqual(HALF_H + 2);
    expect(spot.y - HALF_H).toBeGreaterThanOrEqual(0);
    // Still pierced: the ray (y = 4.5) passes through the pill span.
    expect(Math.abs(spot.y - 4.5)).toBeLessThan(HALF_H);
    expect(spot.x + HALF_W).toBeLessThanOrEqual(BOARD_W);
    expect(spot.contactAdvance).toBeGreaterThan(0);
  });

  it("returns null when the head starts one step from the exit edge", () => {
    // The pill (68px wide for 4 kana) cannot fit ahead of a head in
    // the last column; a label behind the head would be a lie.
    const a = arrow(
      [
        [37, 18],
        [38, 18],
        [39, 18],
      ],
      [1, 0],
    );
    const path = buildFlyPath(a, GRID);
    expect(kanaLabelSpot(path, GRID, HALF_W, HALF_H)).toBeNull();
    expect(BOARD_W).toBe(360);
    expect(BOARD_H).toBe(324);
  });
});

describe("contactTimeFraction", () => {
  it("inverts the flight's ease-out", () => {
    for (const ratio of [0.1, 0.3, 0.55, 0.8, 0.99]) {
      const t = contactTimeFraction(ratio * 200, 200);
      const eased = 1 - (1 - t) * (1 - t);
      expect(eased).toBeCloseTo(ratio, 6);
    }
    expect(contactTimeFraction(0, 200)).toBe(0);
    expect(contactTimeFraction(200, 200)).toBe(1);
    expect(contactTimeFraction(50, 0)).toBe(1);
  });
});

describe("kanaLabelVisual", () => {
  const born = 1000;
  const contact = 1400;
  const gone = 1000 + 500 + 250 + KANA_FADE_MS;

  it("is null outside its life", () => {
    expect(kanaLabelVisual(born - 1, born, contact, gone)).toBeNull();
    expect(kanaLabelVisual(gone, born, contact, gone)).toBeNull();
  });

  it("fades in, flashes at contact, fades out at the end", () => {
    const early = kanaLabelVisual(born + 55, born, contact, gone);
    expect(early?.opacity).toBeCloseTo(0.5, 1);
    const atContact = kanaLabelVisual(contact + 10, born, contact, gone);
    expect(atContact?.flash).toBe(true);
    expect(atContact?.scale).toBeGreaterThan(1);
    const afterFlash = kanaLabelVisual(contact + 200, born, contact, gone);
    expect(afterFlash?.flash).toBe(false);
    expect(afterFlash?.opacity).toBe(1);
    const fading = kanaLabelVisual(gone - 100, born, contact, gone);
    expect(fading?.opacity).toBeLessThan(0.5);
  });
});

describe("sensesOf (fly-through label meanings)", () => {
  it("splits a multi-sense meaning on semicolons", () => {
    expect(sensesOf("gloom; melancholy")).toEqual(["gloom", "melancholy"]);
    expect(sensesOf("chic; style; purity; essence")).toEqual([
      "chic",
      "style",
      "purity",
      "essence",
    ]);
  });

  it("keeps a single sense whole and drops empties", () => {
    expect(sensesOf("monster")).toEqual(["monster"]);
    expect(sensesOf("")).toEqual([]);
    expect(sensesOf(" ; ")).toEqual([]);
    expect(sensesOf("to eat;")).toEqual(["to eat"]);
  });
});
