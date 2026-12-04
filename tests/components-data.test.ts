import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMaskFile } from "../src/app/data";
import { parseComponentsFile } from "../src/render/component-map";

/**
 * Integrity of the shipped component data (scripts/build-components.ts):
 * for every supported word the components must exactly partition the
 * word's mask ink — every ink cell owned by exactly one component,
 * no cell outside the ink, no empty component — and the copy served
 * from public/ must be byte-identical to the data/ source.
 */
const SUPPORTED = [
  "n5-0089",
  "n5-0413",
  "n5-0412",
  "n5-0159",
  "n5-0277",
  "n5-0142",
  "n5-0531",
  "n5-0559",
];

describe("shipped component data", () => {
  for (const wordId of SUPPORTED) {
    it(`${wordId}: components partition the mask ink exactly`, () => {
      const dataJson = readFileSync(`data/components/${wordId}.json`, "utf8");
      const publicJson = readFileSync(
        `public/components/${wordId}.json`,
        "utf8",
      );
      expect(publicJson).toBe(dataJson);
      const parsed = parseComponentsFile(JSON.parse(dataJson));
      expect(parsed.wordId).toBe(wordId);
      expect(parsed.components.length).toBeGreaterThanOrEqual(3);

      const mask = parseMaskFile(
        JSON.parse(readFileSync(`data/masks/${wordId}.json`, "utf8")),
      );
      const ink = new Set<number>();
      mask.forEach((row, y) =>
        row.forEach((on, x) => {
          if (on) ink.add(y * row.length + x);
        }),
      );
      const owned = new Map<number, number>();
      for (const component of parsed.components) {
        expect(component.cells.length).toBeGreaterThan(0);
        for (const f of component.cells) {
          expect(ink.has(f), `cell ${f} is ink`).toBe(true);
          expect(owned.has(f), `cell ${f} owned once`).toBe(false);
          owned.set(f, 1);
        }
      }
      expect(owned.size).toBe(ink.size);
    });

    it(`${wordId}: strokes partition the mask ink exactly`, () => {
      const dataJson = readFileSync(`data/components/${wordId}.json`, "utf8");
      const parsed = parseComponentsFile(JSON.parse(dataJson));
      expect(parsed.strokes.length).toBeGreaterThanOrEqual(13);
      const mask = parseMaskFile(
        JSON.parse(readFileSync(`data/masks/${wordId}.json`, "utf8")),
      );
      const ink = new Set<number>();
      mask.forEach((row, y) =>
        row.forEach((v, x) => {
          if (v) ink.add(y * row.length + x);
        }),
      );
      const seen = new Set<number>();
      for (const stroke of parsed.strokes) {
        expect(stroke.cells.length).toBeGreaterThan(0);
        for (const f of stroke.cells) {
          expect(ink.has(f)).toBe(true);
          expect(seen.has(f)).toBe(false);
          seen.add(f);
        }
      }
      expect(seen.size).toBe(ink.size);
    });
  }
});
