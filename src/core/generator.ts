import { cellKey, DIRS, ray } from "./rules";
import {
  intBelow,
  intInRange,
  mulberry32,
  pick,
  shuffled,
  type Rng,
} from "./rng";
import { solve } from "./solver";
import type { Arrow, Cell, Dir, Level } from "./types";

export interface GenerateParams {
  /** How many arrows to aim for. Default 30 (DESIGN 5.2 target). */
  targetArrows?: number;
  /** Shortest arrow in the main phase. Default 3. */
  minLen?: number;
  /** Longest arrow. Default 10. */
  maxLen?: number;
  /** Probability of turning at each step of the walk. Default 0.3. */
  turnProbability?: number;
  /** Total placement attempts across both phases. Default target * 300. */
  maxAttempts?: number;
  /** Grid cell size copied into the level. Default 9 (prototype). */
  cell?: number;
}

export interface GenerateInput {
  /** mask[row][col] is true when the cell is inside the character. */
  mask: boolean[][];
  seed: number;
  params?: GenerateParams;
}

const DEFAULTS = {
  targetArrows: 30,
  minLen: 3,
  maxLen: 10,
  turnProbability: 0.3,
  cell: 9,
} as const;

/**
 * Deterministically generate a solvable level on a character mask.
 * Algorithm (DESIGN section 3): random walks biased straight, no
 * self-intersection, no stepping on occupied cells, head direction is the
 * last step, arrows whose exit ray crosses their own body are rejected,
 * and a dependency graph (A depends on B when B sits on A's exit ray) is
 * maintained incrementally: a candidate that would close a cycle is
 * rejected, so the finished level is always solvable.
 * The returned level has wordId "" - the caller fills it in.
 */
export function generateLevel(input: GenerateInput): Level {
  const { mask, seed } = input;
  const params = input.params ?? {};
  const targetArrows = params.targetArrows ?? DEFAULTS.targetArrows;
  const minLen = params.minLen ?? DEFAULTS.minLen;
  const maxLen = params.maxLen ?? DEFAULTS.maxLen;
  const turnProbability = params.turnProbability ?? DEFAULTS.turnProbability;
  const maxAttempts = params.maxAttempts ?? targetArrows * 300;
  const cell = params.cell ?? DEFAULTS.cell;

  const rows = mask.length;
  const cols = rows > 0 ? (mask[0]?.length ?? 0) : 0;
  const grid = { cols, rows, cell };
  const level: Level = { wordId: "", grid, seed, arrows: [], solution: [] };
  if (rows === 0 || cols === 0 || targetArrows <= 0) return level;

  const rng: Rng = mulberry32(seed);
  const cellOwner = new Map<string, number>();
  /** deps.get(a) = arrows that must clear before a (a depends on them). */
  const deps = new Map<number, Set<number>>();
  /** rays.get(a) = a's exit ray cells, cached at placement time. */
  const rays = new Map<number, Cell[]>();

  const inMask = (x: number, y: number): boolean =>
    x >= 0 && x < cols && y >= 0 && y < rows && (mask[y]?.[x] ?? false);

  const tryPlaceOnce = (phaseMinLen: number): boolean => {
    // Pick a free in-mask start cell.
    let start: Cell | undefined;
    for (let tries = 0; tries < 64 && start === undefined; tries++) {
      const x = intBelow(rng, cols);
      const y = intBelow(rng, rows);
      if (inMask(x, y) && !cellOwner.has(cellKey(x, y))) start = [x, y];
    }
    if (start === undefined) return false;

    // Random walk, biased straight, never stepping on occupied / own cells.
    const desiredLen = intInRange(rng, phaseMinLen, maxLen);
    const cells: Cell[] = [start];
    const own = new Set<string>([cellKey(start[0], start[1])]);
    let dir: Dir = pick(rng, DIRS);
    while (cells.length < desiredLen) {
      const last = cells[cells.length - 1] as Cell;
      const others = shuffled(
        rng,
        DIRS.filter((d) => d !== dir),
      );
      const candidates =
        rng() < turnProbability ? [...others, dir] : [dir, ...others];
      let stepped = false;
      for (const nextDir of candidates) {
        const nx = last[0] + nextDir[0];
        const ny = last[1] + nextDir[1];
        const key = cellKey(nx, ny);
        if (!inMask(nx, ny) || cellOwner.has(key) || own.has(key)) continue;
        cells.push([nx, ny]);
        own.add(key);
        dir = nextDir;
        stepped = true;
        break;
      }
      if (!stepped) break;
    }
    if (cells.length < phaseMinLen) return false;

    const arrow: Arrow = { id: level.arrows.length, cells, dir };
    const exitRay = ray(arrow, grid);

    // Reject arrows whose exit ray crosses their own body.
    for (const [x, y] of exitRay) {
      if (own.has(cellKey(x, y))) return false;
    }

    // Dependency edges this candidate would add (both directions).
    const candidateDeps = new Set<number>();
    for (const [x, y] of exitRay) {
      const occupant = cellOwner.get(cellKey(x, y));
      if (occupant !== undefined) candidateDeps.add(occupant);
    }
    const newDependents = new Set<number>();
    for (const other of level.arrows) {
      for (const [x, y] of rays.get(other.id) ?? []) {
        if (own.has(cellKey(x, y))) {
          newDependents.add(other.id);
          break;
        }
      }
    }

    // Incremental cycle check. Any new cycle must pass through the
    // candidate, so it exists iff some arrow that would newly depend on
    // the candidate is already reachable from the candidate by following
    // dependency edges (candidate -> ... -> that arrow -> candidate).
    const reachable = new Set<number>();
    const stack = [...candidateDeps];
    while (stack.length > 0) {
      const node = stack.pop() as number;
      if (reachable.has(node)) continue;
      reachable.add(node);
      for (const next of deps.get(node) ?? []) stack.push(next);
    }
    for (const dependent of newDependents) {
      if (reachable.has(dependent)) return false;
    }

    // Accept the arrow and commit its edges.
    level.arrows.push(arrow);
    for (const [x, y] of cells) cellOwner.set(cellKey(x, y), arrow.id);
    deps.set(arrow.id, candidateDeps);
    rays.set(arrow.id, exitRay);
    for (const dependent of newDependents) {
      deps.get(dependent)?.add(arrow.id);
    }
    return true;
  };

  // Phase 1: arrows of at least minLen. Phase 2: allow length 2 to fill gaps.
  const phase1Attempts = Math.floor(maxAttempts * 0.7);
  let attempts = 0;
  while (level.arrows.length < targetArrows && attempts < phase1Attempts) {
    tryPlaceOnce(minLen);
    attempts++;
  }
  while (level.arrows.length < targetArrows && attempts < maxAttempts) {
    tryPlaceOnce(Math.min(2, minLen));
    attempts++;
  }

  const solution = solve(level);
  if (solution === null) {
    // By construction this cannot happen: the incremental cycle check
    // keeps the dependency graph acyclic, and an acyclic level is always
    // solvable. A null here means that invariant was broken - a bug, not
    // a level anyone should ship - so fail loudly instead of returning
    // an unsolvable level with an empty solution.
    throw new Error("generator invariant violated: level is unsolvable");
  }
  level.solution = solution;
  return level;
}
