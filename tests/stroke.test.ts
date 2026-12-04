import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { replay } from "../src/core/solver";
import {
  generateStrokeLevel,
  quantizeStroke,
  strokeTransform,
} from "../src/core/stroke";
import type { Level } from "../src/core/types";
import { validateLevel } from "../src/core/validate";

/**
 * Stroke-following prototype (KanjiVG centre-lines, CC BY-SA 3.0).
 * Data: data/strokes/proto.json, built by scripts/build-stroke-proto.ts
 * from the pinned KanjiVG r20250816 SVGs and the project's real glyph
 * mask pipeline.
 *
 * Core contract under test: ONE standard stroke = ONE continuous
 * arrow. A composite stroke (横折 / 竖折 / 横折钩 …) is a single arrow
 * that turns with the fold — it is never split into two arrows.
 */

interface ProtoChar {
  char: string;
  codepoint: string;
  strokes: Array<{ id: string; type: string; points: Array<[number, number]> }>;
  mask: string[];
}
interface ProtoFile {
  source: { project: string; release: string; license: string };
  chars: ProtoChar[];
}

const proto = JSON.parse(
  readFileSync("data/strokes/proto.json", "utf8"),
) as ProtoFile;

function maskOf(c: ProtoChar): boolean[][] {
  return c.mask.map((row) => [...row].map((ch) => ch === "1"));
}

function gen(c: ProtoChar) {
  return generateStrokeLevel({
    wordId: `stroke-proto-${c.codepoint.slice(2).toLowerCase()}`,
    strokes: c.strokes,
    mask: maskOf(c),
  });
}

function stepDirs(cells: Array<[number, number]>): Set<string> {
  const dirs = new Set<string>();
  for (let i = 1; i < cells.length; i++) {
    const [x0, y0] = cells[i - 1] as [number, number];
    const [x1, y1] = cells[i] as [number, number];
    dirs.add(`${x1 - x0},${y1 - y0}`);
  }
  return dirs;
}

describe("prototype data", () => {
  it("carries its KanjiVG provenance, stroke order and stroke types", () => {
    expect(proto.source.project).toBe("KanjiVG");
    expect(proto.source.release).toBe("r20250816");
    expect(proto.source.license).toBe("CC BY-SA 3.0");
    expect(proto.chars.map((c) => c.char)).toEqual(["永", "日", "山"]);
    // 永: the classic five — 点, 横折钩, 横撇, 撇, 捺 (sample-checked
    // against the standard stroke order, see docs).
    const yong = proto.chars[0] as ProtoChar;
    expect(yong.strokes.map((s) => s.id)).toEqual([
      "s1",
      "s2",
      "s3",
      "s4",
      "s5",
    ]);
    expect(yong.strokes.map((s) => s.type)).toEqual([
      "㇔",
      "㇆/㇚",
      "㇇",
      "㇒",
      "㇏",
    ]);
  });
});

describe("quantizeStroke", () => {
  it("maps every sample stroke inside its mask, orthogonally, without repeats", () => {
    for (const c of proto.chars) {
      const mask = maskOf(c);
      const transform = strokeTransform(c.strokes, mask);
      expect(transform).not.toBeNull();
      for (const s of c.strokes) {
        const cells = quantizeStroke(s.points, mask, transform as never);
        expect(cells, `${c.char} ${s.id}`).not.toBeNull();
        const arr = cells ?? [];
        const seen = new Set<string>();
        for (const [x, y] of arr) {
          expect(mask[y]?.[x]).toBe(true);
          const key = `${x},${y}`;
          expect(seen.has(key), `${c.char} ${s.id} repeats ${key}`).toBe(false);
          seen.add(key);
        }
        for (let i = 1; i < arr.length; i++) {
          const [x0, y0] = arr[i - 1] as [number, number];
          const [x1, y1] = arr[i] as [number, number];
          expect(Math.abs(x1 - x0) + Math.abs(y1 - y0)).toBe(1);
        }
      }
    }
  });
});

describe("generateStrokeLevel: one stroke = one arrow", () => {
  it("produces a valid, solvable level for every sample character", () => {
    for (const c of proto.chars) {
      const mask = maskOf(c);
      const result = gen(c);
      expect(result, c.char).not.toBeNull();
      const level = result?.level as Level;
      expect(validateLevel(level, mask)).toEqual([]);
      expect(replay(level, level.solution)).toBe(true);
    }
  });

  it("has exactly one arrow per stroke, in stroke order, with types kept", () => {
    for (const c of proto.chars) {
      const result = gen(c);
      expect(result?.level.arrows.length, c.char).toBe(c.strokes.length);
      expect(result?.metrics.arrows).toBe(c.strokes.length);
      result?.strokeArrows.forEach((info, i) => {
        expect(info.strokeIndex).toBe(i);
        expect(info.type).toBe(c.strokes[i]?.type);
      });
    }
  });

  it("every arrow follows its own stroke (detour cells stay adjacent to it)", () => {
    for (const c of proto.chars) {
      const mask = maskOf(c);
      const transform = strokeTransform(c.strokes, mask);
      const result = gen(c);
      result?.level.arrows.forEach((arrow, i) => {
        const stroke = c.strokes[i] as ProtoChar["strokes"][number];
        const path =
          quantizeStroke(stroke.points, mask, transform as never) ?? [];
        const onPath = new Set(path.map(([x, y]) => `${x},${y}`));
        let onCount = 0;
        for (const [x, y] of arrow.cells) {
          if (onPath.has(`${x},${y}`)) {
            onCount++;
          } else {
            // A detour cell must hug the stroke path it stands in for.
            const adjacent = path.some(
              ([px, py]) => Math.abs(px - x) + Math.abs(py - y) === 1,
            );
            expect(adjacent, `${c.char} s${i + 1} detour at ${x},${y}`).toBe(
              true,
            );
          }
        }
        expect(onCount / arrow.cells.length).toBeGreaterThanOrEqual(0.8);
      });
    }
  });

  it("composite strokes stay single arrows that turn with the fold", () => {
    // 日 s2 = 横折: one arrow containing horizontal AND downward steps.
    const nichi = gen(proto.chars[1] as ProtoChar);
    const nichiS2 = nichi?.level.arrows[1];
    expect(nichiS2).toBeDefined();
    const d1 = stepDirs(nichiS2?.cells as Array<[number, number]>);
    expect(d1.has("1,0")).toBe(true);
    expect(d1.has("0,1")).toBe(true);
    expect((nichi?.strokeArrows[1]?.turns ?? 0) >= 1).toBe(true);

    // 山 s2 = 竖折: one arrow containing downward AND horizontal steps.
    const yama = gen(proto.chars[2] as ProtoChar);
    const yamaS2 = yama?.level.arrows[1];
    const d2 = stepDirs(yamaS2?.cells as Array<[number, number]>);
    expect(d2.has("0,1")).toBe(true);
    expect(d2.has("1,0")).toBe(true);
    expect((yama?.strokeArrows[1]?.turns ?? 0) >= 1).toBe(true);

    // 永 s2 = 横折钩: one arrow, folds at least twice (fold + hook).
    const yong = gen(proto.chars[0] as ProtoChar);
    expect(yong?.level.arrows.length).toBe(5);
    expect((yong?.strokeArrows[1]?.turns ?? 0) >= 2).toBe(true);
  });

  it("is deterministic: same character, same level, every time", () => {
    for (const c of proto.chars) {
      const a = gen(c);
      const b = gen(c);
      expect(JSON.stringify(a?.level)).toBe(JSON.stringify(b?.level));
    }
  });

  it("arrow direction is the stroke's writing direction at its end", () => {
    // 日 s1 is a vertical stroke written top to bottom: dir (0,1).
    const nichi = gen(proto.chars[1] as ProtoChar);
    expect(nichi?.level.arrows[0]?.dir).toEqual([0, 1]);
    // 山 s2 (竖折) ends running right along the bottom: dir (1,0).
    const yama = gen(proto.chars[2] as ProtoChar);
    expect(yama?.level.arrows[1]?.dir).toEqual([1, 0]);
  });
});
