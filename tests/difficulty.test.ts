import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  anchorsFromArrowCounts,
  DIFFICULTY_TIERS,
  difficultySeed,
  nearestDifficultyTier,
  paramsForDifficulty,
  pickFallbackVariantIndex,
  targetArrowsFor,
} from "../src/app/difficulty";
import { generateVerifiedLevel } from "../src/app/difficulty-gen";
import { parseMaskFile } from "../src/app/data";

/**
 * Issue #18: continuous difficulty mapping, deterministic generation,
 * and the validate + replay gates.
 */

function loadMask(wordId: string): boolean[][] {
  return parseMaskFile(
    JSON.parse(readFileSync(`data/masks/${wordId}.json`, "utf8")),
  );
}

function variantCounts(wordId: string): number[] {
  const levels = JSON.parse(
    readFileSync(`public/levels/${wordId}.json`, "utf8"),
  ) as { arrows: unknown[] }[];
  return levels.map((l) => l.arrows.length);
}

describe("difficulty anchors and mapping", () => {
  it("anchors sort variant counts into lo/mid/hi", () => {
    expect(anchorsFromArrowCounts([50, 46, 50])).toEqual({
      lo: 46,
      mid: 50,
      hi: 50,
    });
    expect(anchorsFromArrowCounts([100, 61, 99])).toEqual({
      lo: 61,
      mid: 99,
      hi: 100,
    });
  });

  it("difficulty 50 targets the middle variant; ends extend beyond", () => {
    const anchors = { lo: 46, mid: 50, hi: 50 };
    expect(targetArrowsFor(50, anchors)).toBe(50);
    expect(targetArrowsFor(0, anchors)).toBeLessThan(46);
    expect(targetArrowsFor(100, anchors)).toBeGreaterThan(50);
  });

  it("target arrows are monotonic non-decreasing over the whole slider", () => {
    for (const anchors of [
      { lo: 46, mid: 50, hi: 50 },
      { lo: 30, mid: 65, hi: 100 },
      { lo: 100, mid: 100, hi: 100 },
    ]) {
      let prev = -1;
      for (let d = 0; d <= 100; d++) {
        const target = targetArrowsFor(d, anchors);
        expect(target, `d=${d}`).toBeGreaterThanOrEqual(prev);
        prev = target;
      }
    }
  });

  it("path parameters grow with difficulty and stay in bounds", () => {
    const anchors = { lo: 40, mid: 60, hi: 90 };
    const easy = paramsForDifficulty(0, anchors);
    const hard = paramsForDifficulty(100, anchors);
    expect(easy.turnProbability).toBeLessThan(hard.turnProbability);
    expect(easy.maxLen).toBeLessThan(hard.maxLen);
    expect(easy.minLen).toBeLessThanOrEqual(hard.minLen);
    for (let d = 0; d <= 100; d += 7) {
      const p = paramsForDifficulty(d, anchors);
      expect(p.maxAttempts).toBeLessThanOrEqual(20_000);
      expect(p.targetArrows).toBeGreaterThanOrEqual(8);
      expect(p.targetArrows).toBeLessThanOrEqual(130);
    }
  });

  it("the same slider value maps differently for different words", () => {
    const small = anchorsFromArrowCounts([46, 50, 50]);
    const large = anchorsFromArrowCounts([99, 100, 100]);
    expect(targetArrowsFor(50, small)).toBe(50);
    expect(targetArrowsFor(50, large)).toBe(100);
  });
});

describe("difficulty seed derivation", () => {
  it("is deterministic and varies with word, difficulty and attempt", () => {
    const base = difficultySeed("n5-0159", 50, 0);
    expect(difficultySeed("n5-0159", 50, 0)).toBe(base);
    expect(difficultySeed("n5-0159", 51, 0)).not.toBe(base);
    expect(difficultySeed("n5-0159", 50, 1)).not.toBe(base);
    expect(difficultySeed("n5-0001", 50, 0)).not.toBe(base);
  });
});

describe("fallback variant choice", () => {
  it("picks the variant closest to the requested target", () => {
    expect(pickFallbackVariantIndex([46, 50, 50], 20)).toBe(0);
    expect(pickFallbackVariantIndex([46, 50, 50], 90)).toBe(1);
    expect(pickFallbackVariantIndex([30, 65, 100], 60)).toBe(1);
    expect(pickFallbackVariantIndex([30, 65, 100], 100)).toBe(2);
  });
});

describe("verified generation (real masks)", () => {
  const wordId = "n5-0159"; // 学校, variants 46-50 arrows
  const mask = loadMask(wordId);
  const anchors = anchorsFromArrowCounts(variantCounts(wordId));

  it("is deterministic: same word + difficulty -> identical level", () => {
    const a = generateVerifiedLevel({
      wordId,
      mask,
      difficulty: 50,
      attempt: 0,
      anchors,
    });
    const b = generateVerifiedLevel({
      wordId,
      mask,
      difficulty: 50,
      attempt: 0,
      anchors,
    });
    expect(a).not.toBeNull();
    expect(JSON.stringify(a?.level)).toBe(JSON.stringify(b?.level));
    expect(a?.level.wordId).toBe(wordId);
  });

  it("arrow counts trend upward from Easy to Hard (large mask)", () => {
    const bigId = "n1-061df73f89"; // 趣, fill 554, variants 100/100/100
    const bigMask = loadMask(bigId);
    const bigAnchors = anchorsFromArrowCounts(variantCounts(bigId));
    const counts = [10, 50, 90].map(
      (d) =>
        generateVerifiedLevel({
          wordId: bigId,
          mask: bigMask,
          difficulty: d,
          attempt: 0,
          anchors: bigAnchors,
        })?.arrows ?? -1,
    );
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts[0]).toBeLessThan(counts[1]!);
    expect(counts[1]).toBeLessThan(counts[2]!);
  }, 60_000);

  it("small masks saturate: Easy still clearly below Default", () => {
    // 学校 (fill 227) physically fits ~50 arrows; high targets plateau.
    // The measurable requirement is Easy < Default and Hard >= Easy.
    const easy = generateVerifiedLevel({
      wordId,
      mask,
      difficulty: 10,
      attempt: 0,
      anchors,
    });
    const def = generateVerifiedLevel({
      wordId,
      mask,
      difficulty: 50,
      attempt: 0,
      anchors,
    });
    const hard = generateVerifiedLevel({
      wordId,
      mask,
      difficulty: 90,
      attempt: 0,
      anchors,
    });
    expect(easy?.arrows).toBeLessThan(def?.arrows ?? 0);
    expect(hard?.arrows).toBeGreaterThanOrEqual(easy?.arrows ?? 0);
  }, 60_000);

  it("every difficulty in steps produces a verified level", () => {
    for (let d = 0; d <= 100; d += 25) {
      const r = generateVerifiedLevel({
        wordId,
        mask,
        difficulty: d,
        attempt: 0,
        anchors,
      });
      expect(r, `d=${d}`).not.toBeNull();
      expect(r!.level.solution.length).toBe(r!.arrows);
    }
  }, 120_000);

  it("a different attempt yields a different layout at the same difficulty", () => {
    const a = generateVerifiedLevel({
      wordId,
      mask,
      difficulty: 50,
      attempt: 0,
      anchors,
    });
    const b = generateVerifiedLevel({
      wordId,
      mask,
      difficulty: 50,
      attempt: 1,
      anchors,
    });
    expect(JSON.stringify(a?.level.arrows)).not.toBe(
      JSON.stringify(b?.level.arrows),
    );
  });

  it("an empty mask can never produce a level (gate holds)", () => {
    const empty = Array.from({ length: 36 }, () => Array(40).fill(false));
    expect(
      generateVerifiedLevel({
        wordId,
        mask: empty,
        difficulty: 50,
        attempt: 0,
        anchors,
      }),
    ).toBeNull();
  });
});

describe("difficulty tiers (game entry simplification)", () => {
  it("are presets on the existing scale (Hard = old Medium)", () => {
    expect(DIFFICULTY_TIERS.map((t) => [t.id, t.label, t.value])).toEqual([
      ["easy", "Easy", 0],
      ["medium", "Medium", 25],
      ["hard", "Hard", 50],
    ]);
  });

  it("nearestDifficultyTier snaps stored defaults to a tier", () => {
    expect(nearestDifficultyTier(25).id).toBe("medium");
    expect(nearestDifficultyTier(0).id).toBe("easy");
    expect(nearestDifficultyTier(50).id).toBe("hard");
    expect(nearestDifficultyTier(100).id).toBe("hard");
    expect(nearestDifficultyTier(10).id).toBe("easy");
    expect(nearestDifficultyTier(90).id).toBe("hard");
    expect(nearestDifficultyTier(30).id).toBe("medium");
    expect(nearestDifficultyTier(37).id).toBe("medium");
    expect(nearestDifficultyTier(38).id).toBe("hard");
    // The (migrated) stored default opens on Medium.
    expect(nearestDifficultyTier(25).value).toBe(25);
  });
});
