import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateOrderedLevel, unitQuotas } from "../src/app/order-gen";
import {
  generateVerifiedLevel,
  type GenerationRequest,
} from "../src/app/difficulty-gen";
import { anchorsFromArrowCounts } from "../src/app/difficulty";
import { parseMaskFile } from "../src/app/data";
import {
  parseComponentsFile,
  strokeOrderScore,
  unitsOf,
} from "../src/render/component-map";
import { validateLevel } from "../src/core/validate";
import { replay } from "../src/core/solver";
import type { Level } from "../src/core/types";

/**
 * Stroke-ordered generation (owner request, 2026-12-05): boards
 * must be clearable strictly in stroke order, so a character can
 * be finished stroke by stroke (the colouring already follows
 * stroke order; generation now matches it).
 */

function loadWord(wordId: string) {
  const variants = JSON.parse(
    readFileSync(`public/levels/${wordId}.json`, "utf8"),
  ) as Level[];
  const mask = parseMaskFile(
    JSON.parse(readFileSync(`public/masks/${wordId}.json`, "utf8")),
  );
  const components = parseComponentsFile(
    JSON.parse(readFileSync(`data/components/${wordId}.json`, "utf8")),
  );
  return {
    variants,
    mask,
    anchors: anchorsFromArrowCounts(variants.map((v) => v.arrows.length)),
    units: unitsOf(components).map((u) => ({
      char: u.char,
      cells: [...u.cells],
    })),
  };
}

describe("unitQuotas", () => {
  it("gives every eligible unit at least one arrow and stays near target", () => {
    const units = [
      { char: "a", cells: Array.from({ length: 100 }, (_, i) => i) },
      { char: "a", cells: Array.from({ length: 50 }, (_, i) => 100 + i) },
      { char: "b", cells: Array.from({ length: 10 }, (_, i) => 150 + i) },
      { char: "b", cells: [160] },
    ];
    const quotas = unitQuotas(units, 30);
    expect(quotas[0]).toBeGreaterThan(quotas[1] as number);
    expect(quotas[1]).toBeGreaterThan(quotas[2] as number);
    expect(quotas[2]).toBeGreaterThanOrEqual(1);
    expect(quotas[3]).toBe(0); // a 1-cell unit cannot host an arrow
    const total = quotas.reduce((s, q) => s + q, 0);
    expect(total).toBeGreaterThanOrEqual(28);
    expect(total).toBeLessThanOrEqual(32);
  });
});

describe("generateOrderedLevel", () => {
  it("is deterministic for a fixed seed", () => {
    const { mask, units } = loadWord("n5-0413");
    const a = generateOrderedLevel({
      mask,
      seed: 777,
      params: { targetArrows: 40 },
      units,
    });
    const b = generateOrderedLevel({
      mask,
      seed: 777,
      params: { targetArrows: 40 },
      units,
    });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("produces valid, solvable, stroke-order-perfect boards for the owner's words", () => {
    for (const wordId of [
      "n1-d19fa15a3f", // 粋 (owner: 米 → 九 → 十)
      "n1-6fc1606473", // 怪獣 (owner: 忄 → 又 → 土)
      "n1-9033ded88e", // 陰気
      "n5-0413", // 電話
    ]) {
      const { mask, units } = loadWord(wordId);
      const level = generateOrderedLevel({
        mask,
        seed: 42,
        params: { targetArrows: 45 },
        units,
      });
      expect(level, wordId).not.toBeNull();
      if (level === null) continue;
      expect(validateLevel(level, mask), wordId).toEqual([]);
      expect(replay(level, level.solution), wordId).toBe(true);
      expect(strokeOrderScore(units, level), wordId).toBe(1);
    }
  });
});

describe("generateVerifiedLevel with units", () => {
  const SAMPLE = [
    "n1-d19fa15a3f",
    "n1-6fc1606473",
    "n1-9033ded88e",
    "n1-9b84f255df",
    "n1-0e38a2be42", // 遺跡 (a strict-greedy failure before the fix)
    "n5-0413",
    "n5-0369",
    "n2-121e30ca31", // 各々
  ];
  for (const wordId of SAMPLE) {
    for (const difficulty of [0, 25, 50]) {
      it(`${wordId} at difficulty ${difficulty} returns an ordered board`, () => {
        const { mask, anchors, units } = loadWord(wordId);
        const req: GenerationRequest = {
          wordId,
          mask,
          difficulty,
          attempt: 0,
          anchors,
          units,
        };
        const gen = generateVerifiedLevel(req);
        expect(gen, wordId).not.toBeNull();
        if (gen === null) return;
        expect(gen.ordered, wordId).toBe(true);
        expect(strokeOrderScore(units, gen.level), wordId).toBe(1);
      });
    }
  }

  it("without units the standard path is unchanged (no ordered flag)", () => {
    const { mask, anchors } = loadWord("n5-0413");
    const gen = generateVerifiedLevel({
      wordId: "n5-0413",
      mask,
      difficulty: 25,
      attempt: 0,
      anchors,
    });
    expect(gen).not.toBeNull();
    expect(gen?.ordered).toBeUndefined();
  });
});
