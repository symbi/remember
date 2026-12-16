import { cellKey, DIRS, ray } from "../core/rules";
import {
  intBelow,
  intInRange,
  mulberry32,
  pick,
  shuffled,
  type Rng,
} from "../core/rng";
import { solve } from "../core/solver";
import type { Arrow, Cell, Dir, Level } from "../core/types";
import type { GenerateParams } from "../core/generator";

/**
 * Stroke-ordered level generation (owner request, 2026-12-05):
 * boards built unit by unit in stroke order, so a player can
 * always clear the board strictly in stroke order — first one
 * stroke's arrows, then the next, character by character. This
 * is what makes the per-stroke green colouring progress the way
 * the owner expects (a character fills green stroke by stroke
 * instead of stalling half-done).
 *
 * The construction mirrors the core generator (seeded random
 * walks, incremental dependency-cycle rejection, so the result
 * is always solvable) with two added constraints:
 *   1. an arrow's walk stays inside its own stroke unit's cells
 *      plus earlier units' cells, with a strict majority in its
 *      own unit, so every arrow belongs to exactly one stroke;
 *   2. a later unit's arrow may never sit on an earlier unit's
 *      exit ray (anywhere in the word), so no dependency path
 *      runs from an earlier stroke to a later one and earlier
 *      strokes are never blocked by later ones. Within a unit,
 *      blocking stays free.
 * Together with the acyclic dependency graph this guarantees
 * the stroke-order greedy clears the whole board.
 *
 * This lives in the app layer next to the other runtime
 * generation (Issue #18, decision D-023); the core generator
 * and the stored levels are untouched.
 */

export interface OrderedUnit {
  char: string;
  cells: number[];
}

export interface OrderedGenerateInput {
  mask: boolean[][];
  seed: number;
  params?: GenerateParams;
  units: OrderedUnit[];
}

const DEFAULTS = {
  targetArrows: 30,
  minLen: 3,
  maxLen: 10,
  turnProbability: 0.3,
  cell: 9,
} as const;

/** Per-unit arrow quotas: proportional to cell counts. */
export function unitQuotas(
  units: OrderedUnit[],
  targetArrows: number,
): number[] {
  const quotas = units.map(() => 0);
  const eligible = units
    .map((u, i) => ({ i, cells: u.cells.length }))
    .filter((e) => e.cells >= 2);
  if (eligible.length === 0 || targetArrows <= 0) return quotas;
  const totalCells = eligible.reduce((s, e) => s + e.cells, 0);
  let assigned = 0;
  for (const e of eligible) {
    const q = Math.max(1, Math.floor((targetArrows * e.cells) / totalCells));
    quotas[e.i] = q;
    assigned += q;
  }
  // Trim or top up the largest units to land near the target.
  const bySize = [...eligible].sort((a, b) => b.cells - a.cells);
  let k = 0;
  while (assigned > targetArrows && bySize.length > 0) {
    const e = bySize[k % bySize.length] as { i: number; cells: number };
    if ((quotas[e.i] as number) > 1) {
      quotas[e.i] = (quotas[e.i] as number) - 1;
      assigned--;
    }
    k++;
    if (k > 10000) break;
  }
  k = 0;
  while (assigned < targetArrows && bySize.length > 0) {
    const e = bySize[k % bySize.length] as { i: number; cells: number };
    quotas[e.i] = (quotas[e.i] as number) + 1;
    assigned++;
    k++;
    if (k > 10000) break;
  }
  return quotas;
}

export function generateOrderedLevel(
  input: OrderedGenerateInput,
): Level | null {
  const { mask, seed, units } = input;
  const params = input.params ?? {};
  const targetArrows = params.targetArrows ?? DEFAULTS.targetArrows;
  const minLen = params.minLen ?? DEFAULTS.minLen;
  const maxLen = params.maxLen ?? DEFAULTS.maxLen;
  const turnProbability = params.turnProbability ?? DEFAULTS.turnProbability;
  const cell = params.cell ?? DEFAULTS.cell;
  const rows = mask.length;
  const cols = rows > 0 ? (mask[0]?.length ?? 0) : 0;
  const grid = { cols, rows, cell };
  const level: Level = { wordId: "", grid, seed, arrows: [], solution: [] };
  if (rows === 0 || cols === 0 || targetArrows <= 0) return null;
  if (units.length === 0) return null;

  const rng: Rng = mulberry32(seed);
  /** placedUnit[arrowId] = the unit the arrow was placed for. */
  const placedUnit: number[] = [];
  const cellOwner = new Map<string, number>();
  const deps = new Map<number, Set<number>>();
  const rays = new Map<number, Cell[]>();
  /** Cells forbidden for the current unit: earlier same-char rays. */
  let forbidden = new Set<string>();

  const quotas = unitQuotas(units, targetArrows);

  let placingUnit = -1;
  const tryPlaceOnce = (
    unitCells: Set<string>,
    allowedCells: Set<string>,
    phaseMinLen: number,
  ): boolean => {
    let start: Cell | undefined;
    const cellList = [...unitCells];
    for (let tries = 0; tries < 64 && start === undefined; tries++) {
      const f = cellList[intBelow(rng, cellList.length)] as string;
      const [x, y] = f.split(",").map(Number) as [number, number];
      if (!cellOwner.has(f)) start = [x, y];
    }
    if (start === undefined) return false;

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
        if (!allowedCells.has(key) || cellOwner.has(key) || own.has(key))
          continue;
        cells.push([nx, ny]);
        own.add(key);
        dir = nextDir;
        stepped = true;
        break;
      }
      if (!stepped) break;
    }
    if (cells.length < phaseMinLen) return false;
    // The arrow must belong to its unit: a strict majority of its
    // body stays in the unit's own cells (the rest may reach into
    // earlier units' territory, never later ones).
    let ownCount = 0;
    for (const key of own) if (unitCells.has(key)) ownCount++;
    if (ownCount * 2 <= cells.length) return false;
    // A later stroke must never block an earlier stroke's exit.
    for (const key of own) if (forbidden.has(key)) return false;

    const arrow: Arrow = { id: level.arrows.length, cells, dir };
    const exitRay = ray(arrow, grid);
    for (const [x, y] of exitRay) {
      if (own.has(cellKey(x, y))) return false;
    }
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
    level.arrows.push(arrow);
    placedUnit[arrow.id] = placingUnit;
    for (const [x, y] of cells) cellOwner.set(cellKey(x, y), arrow.id);
    deps.set(arrow.id, candidateDeps);
    rays.set(arrow.id, exitRay);
    for (const dependent of newDependents) {
      deps.get(dependent)?.add(arrow.id);
    }
    return true;
  };

  // Place unit by unit in global stroke order (character by
  // character). After each unit, its arrows' rays become
  // forbidden ground for ALL later units: no dependency path can
  // then run from an earlier stroke to a later one anywhere in
  // the word, so the stroke-order greedy provably clears the
  // whole board.
  let unitIndex = 0;
  forbidden = new Set<string>();
  while (unitIndex < units.length) {
    {
      const unit = units[unitIndex] as OrderedUnit;
      const quota = quotas[unitIndex] as number;
      const unitCells = new Set(
        unit.cells.map((f) => cellKey(f % cols, Math.floor(f / cols))),
      );
      // Walks may roam this unit plus every earlier unit (their
      // strokes are already complete when this one plays).
      const allowedCells = new Set<string>();
      for (let j = 0; j <= unitIndex; j++) {
        for (const f of (units[j] as OrderedUnit).cells) {
          allowedCells.add(cellKey(f % cols, Math.floor(f / cols)));
        }
      }
      placingUnit = unitIndex;
      if (quota > 0) {
        const budget = Math.max(600, quota * 900);
        const phase1 = Math.floor(budget * 0.7);
        let placed = 0;
        let attempts = 0;
        while (placed < quota && attempts < phase1) {
          if (tryPlaceOnce(unitCells, allowedCells, minLen)) placed++;
          attempts++;
        }
        while (placed < quota && attempts < budget) {
          if (tryPlaceOnce(unitCells, allowedCells, Math.min(2, minLen)))
            placed++;
          attempts++;
        }
      }
      // This unit's rays now constrain every later unit: add the
      // rays of the arrows placed for this unit (tracked
      // explicitly — a roaming arrow's head may end outside its
      // own unit's cells).
      for (const a of level.arrows) {
        if (placedUnit[a.id] !== unitIndex) continue;
        for (const [x, y] of rays.get(a.id) ?? []) {
          forbidden.add(cellKey(x, y));
        }
      }
      unitIndex++;
    }
  }

  if (level.arrows.length === 0) return null;
  const solution = solve(level);
  if (solution === null) return null; // cannot happen by construction
  level.solution = solution;
  return level;
}
