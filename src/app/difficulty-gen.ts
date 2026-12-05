import { generateLevel, type GenerateParams } from "../core/generator";
import { replay } from "../core/solver";
import { validateLevel } from "../core/validate";
import type { Level } from "../core/types";
import { strokeOrderScore } from "../render/component-map";
import {
  difficultySeed,
  paramsForDifficulty,
  type DifficultyAnchors,
} from "./difficulty";
import { generateOrderedLevel, type OrderedUnit } from "./order-gen";

/**
 * The verified generation pipeline (Issue #18), shared verbatim by the
 * Web Worker and the main-thread fallback path.
 *
 * A generated level is only ever returned after three gates:
 *   1. the generator itself completes (it throws on invariant breaks);
 *   2. validateLevel(level, mask) reports no errors;
 *   3. replay(level, level.solution) confirms the solution clears.
 * Any failure returns null — callers must fall back, never display an
 * unverified board.
 */

export interface GenerationRequest {
  wordId: string;
  mask: boolean[][];
  difficulty: number;
  attempt: number;
  anchors: DifficultyAnchors;
  /**
   * The word's stroke units in order, when the caller has them.
   * With units present the pipeline first tries the stroke-ordered
   * generator (boards that can be cleared strictly in stroke
   * order, owner request 2026-12-05); without them, or when the
   * ordered board fails any gate, the standard generator runs.
   */
  units?: OrderedUnit[] | undefined;
}

export interface GeneratedLevel {
  level: Level;
  arrows: number;
  targetArrows: number;
  seed: number;
  params: Required<GenerateParams>;
  /** Wall-clock generation time inside the pipeline (ms). */
  ms: number;
  /** True when the board came from the stroke-ordered generator. */
  ordered?: boolean;
}

export function generateVerifiedLevel(
  req: GenerationRequest,
): GeneratedLevel | null {
  const params = paramsForDifficulty(req.difficulty, req.anchors);
  const seed = difficultySeed(req.wordId, req.difficulty, req.attempt);
  const t0 = performance.now();
  // Stroke-ordered generation first, when the word's units are
  // known: the board must pass the same validation + replay
  // gates, score a perfect stroke-order 1, and reach at least
  // half the target arrow count; otherwise fall through to the
  // standard generator below. (Ordered placement is geometric-
  // ally constrained, so its counts run below target — at Hard
  // typically ~75% — but a board that cannot even reach half
  // would feel broken for its tier.)
  if (req.units !== undefined && req.units.length > 0) {
    const ordered = generateOrderedLevel({
      mask: req.mask,
      seed,
      params,
      units: req.units,
    });
    if (
      ordered !== null &&
      ordered.arrows.length >= params.targetArrows * 0.5 &&
      validateLevel(ordered, req.mask).length === 0 &&
      replay(ordered, ordered.solution) &&
      strokeOrderScore(req.units, ordered) >= 1
    ) {
      const level = { ...ordered, wordId: req.wordId };
      return {
        level,
        arrows: level.arrows.length,
        targetArrows: params.targetArrows,
        seed,
        params,
        ms: performance.now() - t0,
        ordered: true,
      };
    }
  }
  let level: Level;
  try {
    level = generateLevel({ mask: req.mask, seed, params });
  } catch {
    return null;
  }
  level = { ...level, wordId: req.wordId };
  if (level.arrows.length === 0) return null;
  if (validateLevel(level, req.mask).length > 0) return null;
  if (!replay(level, level.solution)) return null;
  return {
    level,
    arrows: level.arrows.length,
    targetArrows: params.targetArrows,
    seed,
    params,
    ms: performance.now() - t0,
  };
}
