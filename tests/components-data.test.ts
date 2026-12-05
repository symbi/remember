import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMaskFile } from "../src/app/data";
import { parseComponentsFile } from "../src/render/component-map";

/**
 * FULL-CATALOG integrity guard for the per-stroke completion data
 * (scripts/build-components.ts). For EVERY playable word:
 *  - a components/strokes file exists in data/ and an identical
 *    copy in public/ (this is the guard that fails CI when a new
 *    word ships without stroke data);
 *  - the strokes exactly partition the word's mask ink (every ink
 *    cell owned by exactly one stroke, no foreign cells);
 *  - the components exactly partition the ink too;
 *  - every character of the word has stroke units, and the unit
 *    count per character equals the stroke count in the pinned
 *    KanjiVG source file (no stroke silently dropped or merged).
 */
const index = JSON.parse(
  readFileSync("data/words/playable-index.json", "utf8"),
) as { words: Array<[string, string, string, string, string, string]> };

function kanjiVgStrokeCount(char: string): number {
  const code = (char.codePointAt(0) ?? 0).toString(16).padStart(5, "0");
  const svg = readFileSync(`data/components/raw/${code}.svg`, "utf8");
  return (svg.match(/id="kvg:[0-9a-f]+-s\d+"/g) ?? []).length;
}

function inkOf(wordId: string): Set<number> {
  const mask = parseMaskFile(
    JSON.parse(readFileSync(`data/masks/${wordId}.json`, "utf8")),
  );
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

describe("full-catalog stroke data (525 playable words)", () => {
  it("the catalog really is the full playable set", () => {
    expect(index.words.length).toBe(525);
  });

  for (const [wordId, , text] of index.words) {
    it(`${wordId} ${text}: complete stroke + component data`, () => {
      const dataJson = readFileSync(`data/components/${wordId}.json`, "utf8");
      const publicJson = readFileSync(
        `public/components/${wordId}.json`,
        "utf8",
      );
      expect(publicJson).toBe(dataJson);
      const parsed = parseComponentsFile(JSON.parse(dataJson));
      expect(parsed.wordId).toBe(wordId);
      expect(parsed.text).toBe(text);

      const ink = inkOf(wordId);
      expectExactPartition(parsed.strokes, ink, `${wordId} strokes`);
      expectExactPartition(parsed.components, ink, `${wordId} components`);

      // Every character is represented, with the full KanjiVG
      // stroke count for that character.
      for (const char of [...text]) {
        const units = parsed.strokes.filter((s) => s.char === char);
        expect(
          units.length,
          `${wordId}: ${char} stroke units == KanjiVG strokes`,
        ).toBe(kanjiVgStrokeCount(char));
      }
    });
  }

  it("regression: 怒り (n1-9b84f255df) — kanji + hiragana strokes", () => {
    const parsed = parseComponentsFile(
      JSON.parse(readFileSync("data/components/n1-9b84f255df.json", "utf8")),
    );
    expect(parsed.strokes.filter((s) => s.char === "怒")).toHaveLength(9);
    expect(parsed.strokes.filter((s) => s.char === "り")).toHaveLength(2);
  });

  it("regression: 々 is real KanjiVG data (3 strokes), not a gap", () => {
    expect(kanjiVgStrokeCount("々")).toBe(3);
    const parsed = parseComponentsFile(
      JSON.parse(readFileSync("data/components/n2-121e30ca31.json", "utf8")),
    );
    expect(parsed.strokes.filter((s) => s.char === "々")).toHaveLength(3);
  });
});
