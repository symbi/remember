import { generateLevel, type GenerateParams } from "../core/generator";
import { replay } from "../core/solver";
import { validateLevel } from "../core/validate";
import type { Level } from "../core/types";
import {
  difficultySeed,
  paramsForDifficulty,
  type DifficultyAnchors,
} from "./difficulty";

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
}

export interface GeneratedLevel {
  level: Level;
  arrows: number;
  targetArrows: number;
  seed: number;
  params: Required<GenerateParams>;
  /** Wall-clock generation time inside the pipeline (ms). */
  ms: number;
}

export function generateVerifiedLevel(
  req: GenerationRequest,
): GeneratedLevel | null {
  const params = paramsForDifficulty(req.difficulty, req.anchors);
  const seed = difficultySeed(req.wordId, req.difficulty, req.attempt);
  const t0 = performance.now();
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
