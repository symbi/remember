import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMaskFile } from "../src/app/data";
import { parseComponentsFile } from "../src/render/component-map";
import { shardEntry } from "./word-data";

/**
 * FULL-CATALOG integrity guard for the per-stroke completion data
 * (scripts/build-components.ts). For EVERY playable word:
 *  - its word-data shard carries components/strokes data (this is
 *    the guard that fails CI when a new word ships without stroke
 *    data);
 *  - the strokes exactly partition the word's mask ink (every ink
 *    cell owned by exactly one stroke, no foreign cells);
 *  - the components exactly partition the ink too;
 *  - every character of the word has stroke units, and the unit
 *    count per character equals the stroke count in the pinned
 *    KanjiVG source file (no stroke silently dropped or merged).
 */
const index = JSON.parse(
  readFileSync("data/words/playable-index.json", "utf8"),
) as { words: Array<[string, string, string, string, string, string | null]> };

const strokeCountCache = new Map<string, number>();
function kanjiVgStrokeCount(char: string): number {
  const cached = strokeCountCache.get(char);
  if (cached !== undefined) return cached;
  const code = (char.codePointAt(0) ?? 0).toString(16).padStart(5, "0");
  const svg = readFileSync(`data/components/raw/${code}.svg`, "utf8");
  const n = (svg.match(/id="kvg:[0-9a-f]+-s\d+"/g) ?? []).length;
  strokeCountCache.set(char, n);
  return n;
}

/**
 * Expected colouring units for a character: the KanjiVG stroke
 * count minus continuation merges. A path typed ㇁ (弯) is never
 * the start of a stroke — when it begins within 1.0 units
 * (109-space) of the previous path's end it is the same stroke
 * band (the ear radical's 横折->弯). Recomputed here from the
 * raw SVG with an independent mini path tracker (absolute
 * endpoints through relative commands).
 */
const unitCountCache = new Map<string, number>();
function kanjiVgUnitCount(char: string): number {
  const cached = unitCountCache.get(char);
  if (cached !== undefined) return cached;
  const code = (char.codePointAt(0) ?? 0).toString(16).padStart(5, "0");
  const svg = readFileSync(`data/components/raw/${code}.svg`, "utf8");
  const paths: { type: string; start: Pt2; end: Pt2 }[] = [];
  for (const m of svg.matchAll(
    /<path id="kvg:[0-9a-f]+-s\d+"[^>]*?kvg:type="([^"]*)"[^>]*? d="([^"]*)"|<path id="kvg:[0-9a-f]+-s\d+"[^>]*? d="([^"]*)"/g,
  )) {
    const d = (m[2] ?? m[3]) as string;
    paths.push({ type: m[1] ?? "", ...trackPath(d) });
  }
  let units = paths.length;
  let prevEnd: Pt2 | null = null;
  for (const p of paths) {
    if (
      prevEnd !== null &&
      p.type === "㇁" &&
      Math.hypot(p.start[0] - prevEnd[0], p.start[1] - prevEnd[1]) <= 1.0
    ) {
      units--;
    }
    prevEnd = p.end;
  }
  unitCountCache.set(char, units);
  return units;
}

type Pt2 = readonly [number, number];

/** Start and end points of an SVG path, following relative commands. */
function trackPath(d: string): { start: Pt2; end: Pt2 } {
  const tokens = d.match(/[A-Za-z]|-?\d+\.?\d*/g) ?? [];
  let i = 0;
  let cmd = "";
  let cur: [number, number] = [0, 0];
  let start: [number, number] = [0, 0];
  const num = (): number => Number(tokens[i++]);
  const pair = (rel: boolean): [number, number] => {
    const x = num();
    const y = num();
    return rel ? [cur[0] + x, cur[1] + y] : [x, y];
  };
  while (i < tokens.length) {
    const t = tokens[i] as string;
    if (/[A-Za-z]/.test(t)) {
      cmd = t;
      i++;
      if (cmd === "Z" || cmd === "z") {
        cur = [...start];
        continue;
      }
      if (cmd === "M" || cmd === "m") {
        cur = pair(cmd === "m");
        start = [...cur];
        cmd = cmd === "m" ? "l" : "L";
        continue;
      }
      if (cmd === "H" || cmd === "h") {
        cur = [cmd === "h" ? cur[0] + num() : num(), cur[1]];
        continue;
      }
      if (cmd === "V" || cmd === "v") {
        cur = [cur[0], cmd === "v" ? cur[1] + num() : num()];
        continue;
      }
      continue;
    }
    const rel = cmd === cmd.toLowerCase();
    const group =
      { c: 6, s: 4, q: 4, t: 2, l: 2, a: 7 }[cmd.toLowerCase()] ?? 2;
    // Consume one group; the current point lands on the group's
    // last coordinate pair (for A, the last two of seven).
    let last: [number, number] = cur;
    for (let k = 0; k < group; k++) {
      const v = num();
      if (cmd.toLowerCase() === "a") {
        if (k === group - 2) last = rel ? [cur[0] + v, last[1]] : [v, last[1]];
        if (k === group - 1) last = [last[0], rel ? cur[1] + v : v];
      } else if (k % 2 === 0) {
        last = [rel ? cur[0] + v : v, last[1]];
      } else {
        last = [last[0], rel ? cur[1] + v : v];
      }
    }
    cur = last;
  }
  return { start, end: cur };
}

function inkOf(wordId: string): Set<number> {
  const mask = parseMaskFile(shardEntry(wordId).mask);
  const ink = new Set<number>();
  mask.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) ink.add(y * row.length + x);
    }),
  );
  return ink;
}

function expectExactPartition(
  units: readonly { cells: number[] }[],
  ink: Set<number>,
  what: string,
): void {
  const seen = new Set<number>();
  for (const unit of units) {
    expect(unit.cells.length, `${what}: no empty unit`).toBeGreaterThan(0);
    for (const f of unit.cells) {
      expect(ink.has(f), `${what}: cell ${f} is ink`).toBe(true);
      expect(seen.has(f), `${what}: cell ${f} owned once`).toBe(false);
      seen.add(f);
    }
  }
  expect(seen.size, `${what}: covers all ink`).toBe(ink.size);
}

describe("full-catalog stroke data (every playable word)", () => {
  it("the catalog really is the full playable set", () => {
    const playable = JSON.parse(
      readFileSync("data/words/playable.json", "utf8"),
    ) as { total: number };
    expect(index.words.length).toBe(playable.total);
    expect(index.words.length).toBeGreaterThanOrEqual(6000);
  });

  for (const [wordId, , text] of index.words) {
    it(`${wordId} ${text}: complete stroke + component data`, () => {
      const parsed = parseComponentsFile(shardEntry(wordId).components);
      expect(parsed.wordId).toBe(wordId);
      expect(parsed.text).toBe(text);

      const ink = inkOf(wordId);
      expectExactPartition(parsed.strokes, ink, `${wordId} strokes`);
      expectExactPartition(parsed.components, ink, `${wordId} components`);

      // Every stroke carries its KanjiVG centreline samples
      // (the renderer's colour-ownership seeds): a flat, even
      // list of finite coordinates inside the board.
      const maskFile = shardEntry(wordId).mask as {
        cols: number;
        rows: number;
      };
      for (const s of parsed.strokes) {
        expect(s.samples, `${wordId}: stroke samples present`).toBeDefined();
        if (s.samples === undefined) continue;
        expect(s.samples.length % 2).toBe(0);
        expect(s.samples.length).toBeGreaterThanOrEqual(4);
        for (let p = 0; p + 1 < s.samples.length; p += 2) {
          const x = s.samples[p] as number;
          const y = s.samples[p + 1] as number;
          expect(x).toBeGreaterThanOrEqual(-1);
          expect(x).toBeLessThanOrEqual(maskFile.cols + 1);
          expect(y).toBeGreaterThanOrEqual(-1);
          expect(y).toBeLessThanOrEqual(maskFile.rows + 1);
        }
      }

      // Every character occurrence is represented, with one unit
      // per KanjiVG stroke, modulo continuation merges (see
      // kanjiVgUnitCount). Strokes are emitted per occurrence in
      // text order; adjacent identical characters merge into one
      // visual run, so consume the flat stroke list occurrence by
      // occurrence using the expected unit count per character.
      let cursor = 0;
      for (const char of [...text]) {
        const expected = kanjiVgUnitCount(char);
        for (let k = 0; k < expected; k++) {
          expect(
            parsed.strokes[cursor + k]?.char,
            `${wordId}: ${char} occurrence stroke ${k}`,
          ).toBe(char);
        }
        cursor += expected;
      }
      expect(cursor, `${wordId}: all strokes accounted for`).toBe(
        parsed.strokes.length,
      );
    });
  }

  it("regression: 怒り (n1-9b84f255df) — kanji + hiragana strokes", () => {
    const parsed = parseComponentsFile(shardEntry("n1-9b84f255df").components);
    expect(parsed.strokes.filter((s) => s.char === "怒")).toHaveLength(9);
    expect(parsed.strokes.filter((s) => s.char === "り")).toHaveLength(2);
  });

  it("regression: 陰気 — the ear radical's fold+curve is ONE unit", () => {
    const parsed = parseComponentsFile(shardEntry("n1-9033ded88e").components);
    const yin = parsed.strokes.filter((s) => s.char === "陰");
    // KanjiVG draws 陰 with 11 paths; s1 (横折) continues into
    // s2 (弯) at the same point, so colouring units are 10.
    expect(kanjiVgStrokeCount("陰")).toBe(11);
    expect(yin).toHaveLength(10);
    // The merged first unit spans the fold rows AND the curve
    // rows (it is the whole connected band, not half of it).
    const rows = (yin[0]?.cells ?? []).map((f) => Math.floor(f / 40));
    expect(Math.min(...rows)).toBeLessThanOrEqual(11);
    expect(Math.max(...rows)).toBeGreaterThanOrEqual(20);
  });

  it("regression: 泳 — 撇 and 捺 share a point but stay separate strokes", () => {
    // 永's 撇 ends where 捺 begins, yet both are primary strokes
    // in every standard: no merge. (KanjiVG 泳 = 8 paths, 8 units.)
    expect(kanjiVgStrokeCount("泳")).toBe(8);
    expect(kanjiVgUnitCount("泳")).toBe(8);
    const parsed = parseComponentsFile(shardEntry("n5-0134").components);
    expect(parsed.strokes.filter((s) => s.char === "泳")).toHaveLength(8);
  });

  it("regression: 々 is real KanjiVG data (3 strokes), not a gap", () => {
    expect(kanjiVgStrokeCount("々")).toBe(3);
    const parsed = parseComponentsFile(shardEntry("n2-121e30ca31").components);
    expect(parsed.strokes.filter((s) => s.char === "々")).toHaveLength(3);
  });
});
