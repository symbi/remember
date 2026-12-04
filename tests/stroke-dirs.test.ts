import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateLevel } from "../src/core/generator";
import { cellKey, ray } from "../src/core/rules";
import { replay } from "../src/core/solver";
import { strokeTransform, strokeVisualPath } from "../src/core/stroke";
import {
  assignStrokeDirections,
  isDiagonalDir,
  quantize8Direction,
  strokeTangentAt,
  type StrokeDirResult,
} from "../src/core/stroke-dirs";
import type { Level } from "../src/core/types";
import { validateLevel } from "../src/core/validate";

/**
 * Stroke-direction demo (third prototype direction): the ORIGINAL
 * game — the original generator's levels, cells, arrows and rules —
 * with only the arrow DIRECTIONS taken from the real strokes'
 * local tangents, quantized to 8 directions. Seeds match the demo
 * page (src/proto/dirs.ts).
 */

interface ProtoChar {
  char: string;
  codepoint: string;
  strokes: Array<{ id: string; type: string; points: Array<[number, number]> }>;
  mask: string[];
}

const proto = JSON.parse(readFileSync("data/strokes/proto.json", "utf8")) as {
  chars: ProtoChar[];
};

const SEEDS: Record<string, number> = { 永: 7, 日: 42, 山: 42 };

function maskOf(c: ProtoChar): boolean[][] {
  return c.mask.map((row) => [...row].map((ch) => ch === "1"));
}

function boards(c: ProtoChar): { original: Level; stroked: StrokeDirResult } {
  const mask = maskOf(c);
  const original = generateLevel({ mask, seed: SEEDS[c.char] ?? 7 });
  original.wordId = `dirs-test-${c.char}`;
  const transform = strokeTransform(c.strokes, mask);
  if (transform === null) throw new Error("no transform");
  const visualPaths = c.strokes.map((s) =>
    strokeVisualPath(s.points, transform),
  );
  return { original, stroked: assignStrokeDirections(original, visualPaths) };
}

describe("quantize8Direction", () => {
  it("maps tangents to the 8 compass directions", () => {
    expect(quantize8Direction(1, 0)).toEqual([1, 0]);
    expect(quantize8Direction(0.9, 0.44)).toEqual([1, 1]); // ~26°: inside the down-right sector
    expect(quantize8Direction(-0.95, 0.32)).toEqual([-1, 0]);
    expect(quantize8Direction(-0.7, 0.7)).toEqual([-1, 1]);
    expect(quantize8Direction(0.02, 1)).toEqual([0, 1]);
    expect(quantize8Direction(-0.72, -0.69)).toEqual([-1, -1]);
  });
});

describe("stroke-direction levels", () => {
  it("the baseline is a valid original level for every character", () => {
    for (const c of proto.chars) {
      const { original } = boards(c);
      expect(validateLevel(original, maskOf(c))).toEqual([]);
      expect(original.arrows.length).toBe(30);
    }
  });

  it("changes ONLY directions: same arrows, same cells, same order", () => {
    for (const c of proto.chars) {
      const { original, stroked } = boards(c);
      expect(stroked.level.arrows.length).toBe(original.arrows.length);
      stroked.level.arrows.forEach((a, i) => {
        expect(a.id).toBe(original.arrows[i]?.id);
        expect(a.cells).toEqual(original.arrows[i]?.cells);
      });
    }
  });

  it("every direction is one of the 8 unit directions", () => {
    for (const c of proto.chars) {
      const { stroked } = boards(c);
      for (const a of stroked.level.arrows) {
        const dx: number = a.dir[0];
        const dy: number = a.dir[1];
        expect([-1, 0, 1]).toContain(dx);
        expect([-1, 0, 1]).toContain(dy);
        expect(dx === 0 && dy === 0).toBe(false);
      }
    }
  });

  it("stays solvable, and no arrow's ray crosses its own body", () => {
    for (const c of proto.chars) {
      const { stroked } = boards(c);
      expect(replay(stroked.level, stroked.level.solution)).toBe(true);
      for (const a of stroked.level.arrows) {
        const own = new Set(a.cells.map(([x, y]) => cellKey(x, y)));
        const crosses = ray(a, stroked.level.grid).some(([x, y]) =>
          own.has(cellKey(x, y)),
        );
        expect(crosses, `${c.char} arrow ${a.id}`).toBe(false);
      }
    }
  });

  it("most arrows end up pointing along their stroke", () => {
    for (const c of proto.chars) {
      const { stroked } = boards(c);
      const s = stroked.stats;
      expect(s.total).toBe(30);
      // Measured: 永 24/30, 日 26/30, 山 23/30 along-stroke.
      expect(s.alongStroke / s.total).toBeGreaterThanOrEqual(0.7);
      expect(s.alongStroke).toBeGreaterThanOrEqual(20);
      expect(s.changed).toBeGreaterThanOrEqual(15);
    }
  });

  it("永 gains real diagonals for 撇 and 捺", () => {
    const yong = proto.chars[0] as ProtoChar;
    const { stroked } = boards(yong);
    const dirs = stroked.level.arrows.map((a) => a.dir);
    const downLeft = dirs.filter((d) => d[0] < 0 && d[1] > 0).length;
    const downRight = dirs.filter((d) => d[0] > 0 && d[1] > 0).length;
    // Arrows near the 横折钩's hook point back up and/or left (the
    // hook region is small, so its arrows quantize to ↖, ↑ or ←
    // depending on exactly where their heads land).
    const hookDirs = dirs.filter(
      (d) => d[1] < 0 || (d[0] < 0 && d[1] === 0),
    ).length;
    expect(stroked.stats.diagonal).toBeGreaterThanOrEqual(10);
    expect(downLeft).toBeGreaterThanOrEqual(2);
    expect(downRight).toBeGreaterThanOrEqual(2);
    expect(hookDirs).toBeGreaterThanOrEqual(1);
    expect(dirs.some((d) => isDiagonalDir(d))).toBe(true);
  });

  it("is deterministic", () => {
    for (const c of proto.chars) {
      const a = boards(c).stroked.level;
      const b = boards(c).stroked.level;
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it("tangent field: the middle of 永's 撇 points down-left, 捺 down-right", () => {
    const yong = proto.chars[0] as ProtoChar;
    const mask = maskOf(yong);
    const transform = strokeTransform(yong.strokes, mask);
    if (transform === null) throw new Error("no transform");
    const paths = yong.strokes.map((s) =>
      strokeVisualPath(s.points, transform),
    );
    const pie = paths[3] as Array<[number, number]>;
    const na = paths[4] as Array<[number, number]>;
    const pieMid = pie[Math.floor(pie.length / 2)] as [number, number];
    const naMid = na[Math.floor(na.length / 2)] as [number, number];
    const tp = strokeTangentAt(paths, pieMid[0], pieMid[1]);
    const tn = strokeTangentAt(paths, naMid[0], naMid[1]);
    expect(tp).not.toBeNull();
    expect(tn).not.toBeNull();
    expect((tp as [number, number])[0]).toBeLessThan(0);
    expect((tp as [number, number])[1]).toBeGreaterThan(0);
    expect((tn as [number, number])[0]).toBeGreaterThan(0);
    expect((tn as [number, number])[1]).toBeGreaterThan(0);
  });
});
