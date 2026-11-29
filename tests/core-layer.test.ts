import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Arrow, Level, Word } from "../src/core/types";

const FORBIDDEN = [
  "document",
  "window",
  "wx",
  "navigator",
  "globalThis",
  "localStorage",
  "requestAnimationFrame",
  "fetch",
];

function listTsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return listTsFiles(path);
    return path.endsWith(".ts") ? [path] : [];
  });
}

describe("src/core layer guard", () => {
  it("contains no DOM / Canvas / platform API references", () => {
    const files = listTsFiles(join(process.cwd(), "src/core"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const token of FORBIDDEN) {
        const pattern = new RegExp(`\\b${token}\\b`);
        expect(
          pattern.test(source),
          `${file} must not reference ${token}`,
        ).toBe(false);
      }
      expect(source).not.toMatch(/\bcanvas\b/i);
      expect(source).not.toMatch(/from\s+["'][^"']*(dom|canvas)/i);
      expect(
        source.includes("Math.random"),
        `${file} must not use Math.random`,
      ).toBe(false);
    }
  });
});

describe("core types", () => {
  it("can describe an arrow, a level and a word (type-only smoke test)", () => {
    const arrow: Arrow = {
      id: 0,
      cells: [
        [3, 5],
        [4, 5],
      ],
      dir: [1, 0],
    };
    const level: Level = {
      wordId: "n5-gakkou",
      grid: { cols: 40, rows: 36, cell: 9 },
      seed: 12345,
      arrows: [arrow],
      solution: [0],
    };
    const word: Word = {
      id: "n5-gakkou",
      level: "N5",
      text: "学校",
      reading: "がっこう",
      meaning_en: "school",
      meaning_zh: "学校",
      audio: "n5-gakkou",
    };
    expect(level.arrows[0]?.id).toBe(0);
    expect(word.id).toBe(level.wordId);
    expect(level.solution).toEqual([0]);
  });
});
