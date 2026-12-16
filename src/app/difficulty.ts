import type { GenerateParams } from "../core/generator";

/**
 * Continuous arrow difficulty (Issue #18).
 *
 * A slider value 0-100 maps deterministically to generator parameters.
 * The mapping is anchored per word on the arrow counts of its three
 * pre-generated variants (lo / mid / hi), so the same slider value
 * means "relative to this word's usual density" on every mask:
 *
 *   difficulty 0   -> about 55% of the easiest variant's arrows
 *   difficulty 50  -> the middle variant's arrow count (Default)
 *   difficulty 100 -> about 120% of the hardest variant's arrows
 *
 * Path parameters (length range, turn probability) interpolate
 * monotonically with the slider. Everything here is a pure function:
 * the same word + difficulty + attempt always yields the same seed
 * and parameters, hence the same generated level.
 */

export interface DifficultyAnchors {
  lo: number;
  mid: number;
  hi: number;
}

export const MIN_TARGET_ARROWS = 8;
export const MAX_TARGET_ARROWS = 130;
/** Generation attempt budget cap (bounds worst-case generation time). */
export const MAX_GENERATION_ATTEMPTS = 20_000;

/**
 * The three difficulty tiers offered as buttons in the game. They
 * are presets on the existing 0-100 scale, not new mechanics.
 * Retuned 2026-12-05 (owner playtest: the old Hard at 100 was
 * far too dense for anyone to use, and Medium sat too close to
 * it): Hard is now the OLD Medium (50), and the new Medium (25)
 * sits halfway between Easy (0) and Hard. Catalog-average target
 * arrows: Easy 28 / Medium 40 / Hard 53 (was 28 / 53 / 66).
 */
export interface DifficultyTier {
  id: "easy" | "medium" | "hard";
  label: string;
  value: number;
}

export const DIFFICULTY_TIERS: readonly DifficultyTier[] = [
  { id: "easy", label: "Easy", value: 0 },
  { id: "medium", label: "Medium", value: 25 },
  { id: "hard", label: "Hard", value: 50 },
];

/** The tier nearest to an arbitrary stored difficulty value. */
export function nearestDifficultyTier(value: number): DifficultyTier {
  const d = clampDifficulty(value);
  let best = DIFFICULTY_TIERS[1] as DifficultyTier; // Medium
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const tier of DIFFICULTY_TIERS) {
    const diff = Math.abs(tier.value - d);
    // Ties resolve toward Medium, the default.
    if (
      diff < bestDiff ||
      (diff === bestDiff &&
        Math.abs(tier.value - 50) < Math.abs(best.value - 50))
    ) {
      best = tier;
      bestDiff = diff;
    }
  }
  return best;
}

/** Anchors from a word's variant arrow counts (any order, >= 1 value). */
export function anchorsFromArrowCounts(counts: number[]): DifficultyAnchors {
  const sorted = [...counts].sort((a, b) => a - b);
  const lo = sorted[0] ?? 30;
  const hi = sorted[sorted.length - 1] ?? lo;
  const mid = sorted[Math.floor(sorted.length / 2)] ?? lo;
  return { lo, mid, hi };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clampDifficulty(difficulty: number): number {
  if (!Number.isFinite(difficulty)) return 50;
  return Math.min(100, Math.max(0, Math.round(difficulty)));
}

/** Target arrow count for a difficulty value, anchored per word. */
export function targetArrowsFor(
  difficulty: number,
  anchors: DifficultyAnchors,
): number {
  const d = clampDifficulty(difficulty);
  const raw =
    d <= 50
      ? lerp(anchors.lo * 0.55, anchors.mid, d / 50)
      : lerp(anchors.mid, anchors.hi * 1.2, (d - 50) / 50);
  return Math.min(
    MAX_TARGET_ARROWS,
    Math.max(MIN_TARGET_ARROWS, Math.round(raw)),
  );
}

/** Full generator parameters for a difficulty value. */
export function paramsForDifficulty(
  difficulty: number,
  anchors: DifficultyAnchors,
): Required<GenerateParams> {
  const d = clampDifficulty(difficulty);
  const t = d / 100;
  const targetArrows = targetArrowsFor(d, anchors);
  return {
    targetArrows,
    minLen: Math.round(lerp(2, 3, t)),
    maxLen: Math.round(lerp(6, 12, t)),
    turnProbability: lerp(0.18, 0.48, t),
    maxAttempts: Math.min(targetArrows * 300, MAX_GENERATION_ATTEMPTS),
    cell: 9,
  };
}

/**
 * Deterministic seed for (word, difficulty, attempt). FNV-1a over a
 * versioned string, so a generator change can bump the version tag
 * instead of silently reshuffling every preview.
 */
export function difficultySeed(
  wordId: string,
  difficulty: number,
  attempt: number,
): number {
  const text = `i18-v1|${wordId}|${clampDifficulty(difficulty)}|${attempt}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Index of the pre-generated variant whose arrow count is closest to
 * the target (the fallback when generation fails). Ties prefer the
 * lower count (the gentler surprise), then the lower index.
 */
export function pickFallbackVariantIndex(
  arrowCounts: number[],
  targetArrows: number,
): number {
  let best = 0;
  let bestDiff = Number.POSITIVE_INFINITY;
  arrowCounts.forEach((count, index) => {
    const diff = Math.abs(count - targetArrows);
    if (diff < bestDiff || (diff === bestDiff && count < arrowCounts[best]!)) {
      best = index;
      bestDiff = diff;
    }
  });
  return best;
}
