import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { replay } from "../src/core/solver";
import {
  VISUAL_MAX_GAP,
  generateStrokeLevel,
  pathEndTangent,
  type StrokeLevelResult,
} from "../src/core/stroke";
import { validateLevel } from "../src/core/validate";

/**
 * Visual layer of the stroke-following prototype: arrows are drawn
 * along each stroke's CONTINUOUS trajectory (diagonals, curves,
 * continuous folds, hook retraces), with arrowheads aligned to the
 * path's end tangent. The grid cells stay the logic layer. These
 * tests pin the geometry the renderer relies on, against the same
 * pinned KanjiVG sample data as tests/stroke.test.ts. Thresholds
 * come from measuring the real paths (see
 * docs/stroke-following-prototype.md, "Visual layer").
 */

interface ProtoChar {
  char: string;
  codepoint: string;
  strokes: Array<{ id: string; type: string; points: Array<[number, number]> }>;
  mask: string[];
}
interface ProtoFile {
  chars: ProtoChar[];
}

const proto = JSON.parse(
  readFileSync("data/strokes/proto.json", "utf8"),
) as ProtoFile;

function maskOf(c: ProtoChar): boolean[][] {
  return c.mask.map((row) => [...row].map((ch) => ch === "1"));
}

function gen(c: ProtoChar): StrokeLevelResult {
  const result = generateStrokeLevel({
    wordId: `stroke-proto-${c.codepoint.slice(2).toLowerCase()}`,
    strokes: c.strokes,
    mask: maskOf(c),
  });
  if (result === null) throw new Error(`${c.char}: generation failed`);
  return result;
}

const yong = () => gen(proto.chars[0] as ProtoChar);
const nichi = () => gen(proto.chars[1] as ProtoChar);
const yama = () => gen(proto.chars[2] as ProtoChar);

type Pt = [number, number];

function first(path: Pt[]): Pt {
  return path[0] as Pt;
}
function last(path: Pt[]): Pt {
  return path[path.length - 1] as Pt;
}
function maxGap(path: Pt[]): number {
  let best = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1] as Pt;
    const b = path[i] as Pt;
    best = Math.max(best, Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return best;
}

describe("visual paths: one continuous path per stroke", () => {
  it("aligns with the arrows and stays on the board", () => {
    for (const c of proto.chars) {
      const result = gen(c);
      expect(result.visualPaths.length).toBe(result.level.arrows.length);
      for (const path of result.visualPaths) {
        expect(path.length).toBeGreaterThan(2);
        for (const [x, y] of path) {
          expect(Number.isFinite(x)).toBe(true);
          expect(Number.isFinite(y)).toBe(true);
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(40);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(36);
        }
      }
    }
  });

  it("has no breaks: consecutive points are densely spaced", () => {
    for (const c of proto.chars) {
      const result = gen(c);
      result.visualPaths.forEach((path, i) => {
        expect(maxGap(path), `${c.char} s${i + 1}`).toBeLessThanOrEqual(
          VISUAL_MAX_GAP + 0.01,
        );
      });
    }
  });

  it("coincides with the glyph ink (every point within one cell of the mask)", () => {
    for (const c of proto.chars) {
      const mask = maskOf(c);
      const ink: Pt[] = [];
      mask.forEach((row, y) =>
        row.forEach((v, x) => {
          if (v) ink.push([x, y]);
        }),
      );
      const result = gen(c);
      result.visualPaths.forEach((path, i) => {
        for (const [x, y] of path) {
          const cx = Math.floor(x);
          const cy = Math.floor(y);
          let best = Infinity;
          for (const [gx, gy] of ink) {
            best = Math.min(
              best,
              Math.max(Math.abs(gx - cx), Math.abs(gy - cy)),
            );
          }
          expect(
            best,
            `${c.char} s${i + 1} at ${cx},${cy}`,
          ).toBeLessThanOrEqual(1);
        }
      });
    }
  });

  it("starts where its grid arrow starts (logic and visual agree at the head)", () => {
    for (const c of proto.chars) {
      const result = gen(c);
      result.level.arrows.forEach((arrow, i) => {
        const path = result.visualPaths[i] as Pt[];
        const [sx, sy] = first(path);
        const [gx, gy] = arrow.cells[0] as Pt;
        const cheb = Math.max(
          Math.abs(Math.floor(sx) - gx),
          Math.abs(Math.floor(sy) - gy),
        );
        expect(cheb, `${c.char} s${i + 1}`).toBeLessThanOrEqual(1);
      });
    }
  });

  it("is deterministic", () => {
    for (const c of proto.chars) {
      expect(JSON.stringify(gen(c).visualPaths)).toBe(
        JSON.stringify(gen(c).visualPaths),
      );
    }
  });
});

describe("diagonal strokes are true diagonals", () => {
  it("撇 (永 s4) sweeps continuously down-left", () => {
    const path = yong().visualPaths[3] as Pt[];
    const [x0, y0] = first(path);
    const [x1, y1] = last(path);
    expect(x1 - x0).toBeLessThan(-3);
    expect(y1 - y0).toBeGreaterThan(3);
    // Progressive sweep: x decreases in both halves of the stroke.
    const mid = path[Math.floor(path.length / 2)] as Pt;
    expect(mid[0]).toBeLessThan(x0 - 1);
    expect(x1).toBeLessThan(mid[0] - 1);
    // Not a staircase of pure cardinal steps: most segments move in
    // x and y at the same time.
    let diagonal = 0;
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1] as Pt;
      const b = path[i] as Pt;
      if (Math.abs(b[0] - a[0]) > 0.001 && Math.abs(b[1] - a[1]) > 0.001) {
        diagonal++;
      }
      total++;
    }
    expect(diagonal / total).toBeGreaterThan(0.5);
    const tangent = pathEndTangent(path);
    expect(tangent).not.toBeNull();
    expect((tangent as Pt)[0]).toBeLessThan(0);
    expect((tangent as Pt)[1]).toBeGreaterThan(0);
  });

  it("捺 (永 s5) sweeps continuously down-right", () => {
    const path = yong().visualPaths[4] as Pt[];
    const [x0, y0] = first(path);
    const [x1, y1] = last(path);
    expect(x1 - x0).toBeGreaterThan(3);
    expect(y1 - y0).toBeGreaterThan(3);
    const tangent = pathEndTangent(path);
    expect(tangent).not.toBeNull();
    expect((tangent as Pt)[0]).toBeGreaterThan(0);
    expect((tangent as Pt)[1]).toBeGreaterThan(0);
  });
});

describe("arrowhead tangent follows the path's own end", () => {
  it("is a unit vector pointing along the path's final run", () => {
    for (const c of proto.chars) {
      const result = gen(c);
      result.visualPaths.forEach((path, i) => {
        const tangent = pathEndTangent(path) as Pt;
        expect(Math.hypot(tangent[0], tangent[1])).toBeCloseTo(1, 5);
        // Reference: the path's own direction over its final 0.5
        // cells of arc — a shorter window than the tangent's, so
        // this checks the tangent tracks the LOCAL end direction
        // (for 横折钩 that is the hook itself, not the descent that
        // precedes it).
        const [ex, ey] = last(path);
        let acc = 0;
        let anchor = first(path);
        for (let j = path.length - 1; j > 0; j--) {
          const a = path[j] as Pt;
          const b = path[j - 1] as Pt;
          acc += Math.hypot(a[0] - b[0], a[1] - b[1]);
          anchor = b;
          if (acc >= 0.5) break;
        }
        const dx = ex - anchor[0];
        const dy = ey - anchor[1];
        const len = Math.hypot(dx, dy);
        const dot = (tangent[0] * dx) / len + (tangent[1] * dy) / len;
        expect(dot, `${c.char} s${i + 1}`).toBeGreaterThan(0.8);
      });
    }
  });

  it("gives a straight-down head for a vertical stroke and a rightward head for 竖折", () => {
    const t1 = pathEndTangent(nichi().visualPaths[0] as Pt[]) as Pt;
    expect(t1[1]).toBeGreaterThan(0.9);
    expect(Math.abs(t1[0])).toBeLessThan(0.45);
    const t2 = pathEndTangent(yama().visualPaths[1] as Pt[]) as Pt;
    expect(t2[0]).toBeGreaterThan(0.9);
    expect(Math.abs(t2[1])).toBeLessThan(0.45);
  });
});

describe("composite strokes stay whole in the visual path", () => {
  it("横折 (日 s2): one path, rightward run then downward run", () => {
    const path = nichi().visualPaths[1] as Pt[];
    const [x0, y0] = first(path);
    // Find the corner: the first point where the path has gained
    // most of its horizontal extent.
    const [, yEnd] = last(path);
    const corner = path.findIndex(([x]) => x - x0 >= 8);
    expect(corner).toBeGreaterThan(0);
    const cornerPt = path[corner] as Pt;
    expect(Math.abs(cornerPt[1] - y0)).toBeLessThanOrEqual(2.5);
    expect(yEnd - cornerPt[1]).toBeGreaterThanOrEqual(8);
  });

  it("横折钩 (永 s2): one path, and the hook retrace is NOT erased", () => {
    const path = yong().visualPaths[1] as Pt[];
    let ymaxI = 0;
    path.forEach((p, i) => {
      if (p[1] > (path[ymaxI] as Pt)[1]) ymaxI = i;
    });
    const bottomX = (path[ymaxI] as Pt)[0];
    const [endX] = last(path);
    // After the bottom, the brush hooks back to the left.
    expect(bottomX - endX).toBeGreaterThanOrEqual(1.5);
    // And the arrowhead points back up-left, along the hook.
    const tangent = pathEndTangent(path) as Pt;
    expect(tangent[0]).toBeLessThanOrEqual(-0.45);
    expect(tangent[1]).toBeLessThanOrEqual(-0.45);
  });

  it("竖折 (山 s2): one path, downward run then rightward run", () => {
    const path = yama().visualPaths[1] as Pt[];
    const [x0, y0] = first(path);
    const [xEnd] = last(path);
    const corner = path.findIndex(([, y]) => y - y0 >= 7);
    expect(corner).toBeGreaterThan(0);
    const cornerPt = path[corner] as Pt;
    expect(Math.abs(cornerPt[0] - x0)).toBeLessThanOrEqual(2.5);
    expect(xEnd - cornerPt[0]).toBeGreaterThanOrEqual(15);
  });
});

describe("rendering / hit / solving stay consistent", () => {
  it("the logic layer is untouched: levels still validate and replay", () => {
    for (const c of proto.chars) {
      const result = gen(c);
      expect(validateLevel(result.level, maskOf(c))).toEqual([]);
      expect(replay(result.level, result.level.solution)).toBe(true);
      expect(result.level.arrows.length).toBe(c.strokes.length);
    }
  });
});
