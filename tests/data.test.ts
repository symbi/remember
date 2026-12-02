import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { replay } from "../src/core/solver";
import { validateLevel } from "../src/core/validate";
import type { Level, Word } from "../src/core/types";

const words = JSON.parse(readFileSync("data/words/n5.json", "utf8")) as Word[];
const candidateIds = JSON.parse(
  readFileSync("data/words/candidates.json", "utf8"),
) as string[];

interface MaskFile {
  wordId: string;
  cols: number;
  rows: number;
  /** Rows as "0"/"1" strings (compact storage format). */
  mask: string[];
}

function decodeMask(file: MaskFile): boolean[][] {
  return file.mask.map((row) => [...row].map((c) => c === "1"));
}

describe("word list", () => {
  it("has about 660 words with stable unique ids in order", () => {
    expect(words.length).toBeGreaterThanOrEqual(650);
    expect(words.length).toBeLessThanOrEqual(700);
    const ids = new Set(words.map((w) => w.id));
    expect(ids.size).toBe(words.length);
    words.forEach((w, i) => {
      expect(w.id).toBe(`n5-${String(i + 1).padStart(4, "0")}`);
      expect(w.level).toBe("N5");
      expect(w.text.length).toBeGreaterThan(0);
      expect(w.reading.length).toBeGreaterThan(0);
      expect((w.meaning_en ?? "").length).toBeGreaterThan(0);
    });
  });

  it("has exactly 12 candidates, all present in the list", () => {
    expect(candidateIds.length).toBe(12);
    const ids = new Set(words.map((w) => w.id));
    for (const id of candidateIds) expect(ids.has(id)).toBe(true);
  });
});

describe("candidate levels", () => {
  it("every candidate has 3 levels, all valid, solvable, >= 30 arrows", () => {
    for (const id of candidateIds) {
      const mask = decodeMask(
        JSON.parse(readFileSync(`data/masks/${id}.json`, "utf8")) as MaskFile,
      );
      const levels = JSON.parse(
        readFileSync(`public/levels/${id}.json`, "utf8"),
      ) as Level[];
      expect(levels.length, `${id} has 3 levels`).toBe(3);
      levels.forEach((level, i) => {
        expect(level.wordId).toBe(id);
        expect(level.seed).toBe(i + 1);
        expect(validateLevel(level, mask), `${id} seed ${i + 1}`).toEqual([]);
        expect(replay(level, level.solution)).toBe(true);
        expect(level.arrows.length).toBeGreaterThanOrEqual(30);
      });
    }
  });
});
