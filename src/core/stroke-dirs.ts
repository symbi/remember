import { cellKey } from "./rules";
import { solve } from "./solver";
import type { Arrow, Cell, Dir, Level } from "./types";

/**
 * Stroke-direction arrows (prototype, third direction for PR #23).
 *
 * The board keeps the ORIGINAL game exactly: the same generator, the
 * same small independent arrows, the same cells, blocking, solver
 * and pacing. The ONLY change is each arrow's direction: instead of
 * "the last step of a random walk", an arrow points along the real
 * stroke it sits on — 横 arrows point right, 竖 down, 撇 down-left,
 * 捺 down-right, and inside a composite stroke the arrows before a
 * fold point one way and the arrows after it point the new way.
 *
 * Method: for each arrow, take the local tangent of the character's
 * continuous stroke paths (strokeVisualPath, cell units) at the
 * arrow's head cell, quantize it to one of EIGHT directions, and use
 * that as the arrow's dir. Two safeguards keep the puzzle valid:
 *
 *  1. Self-crossing: if the new exit ray would cross the arrow's own
 *     body (validateLevel forbids this), the two neighbouring
 *     sectors (±45°) are tried; if all three cross, the original
 *     direction is kept.
 *  2. Solvability: changing rays changes the dependency graph. If a
 *     dependency cycle appears, arrows on the cycle are reverted to
 *     their original directions one at a time until the graph is
 *     acyclic again (the original directions are acyclic by the
 *     generator's construction, so this always terminates). The
 *     finished level is verified with the solver.
 *
 * EIGHT directions are a deliberate prototype widening: the shipped
 * `Dir` type and validateLevel still describe the four cardinal
 * directions (dir must equal the last step). Diagonal dirs are
 * stored here through a documented cast, and the impact of making
 * 8 directions official is evaluated in
 * docs/stroke-following-prototype.md (section B3) — the game's
 * rules/solver were NOT changed by this module: ray stepping,
 * blocking and solving already operate on dir components generically.
 */

/** An 8-direction unit step: components in {-1, 0, 1}, not both 0. */
export type Dir8 = readonly [number, number];

const DIR8_TABLE: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

/** Quantize a continuous direction to the nearest of 8 directions. */
export function quantize8Direction(tx: number, ty: number): Dir8 {
  const sector = Math.round(Math.atan2(ty, tx) / (Math.PI / 4));
  return DIR8_TABLE[((sector % 8) + 8) % 8] as Dir8;
}

export function isDiagonalDir(dir: Dir8): boolean {
  return dir[0] !== 0 && dir[1] !== 0;
}

/**
 * Local tangent of the stroke paths at a board position (cell
 * units): the direction of the nearest stroke sample, measured over
 * ~1 cell of arc on either side so a single sample's noise cannot
 * flip it. Returns null when there are no paths.
 */
export function strokeTangentAt(
  paths: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
  x: number,
  y: number,
): [number, number] | null {
  let bestDist = Number.POSITIVE_INFINITY;
  let bestPath: ReadonlyArray<readonly [number, number]> | null = null;
  let bestIndex = -1;
  for (const path of paths) {
    for (let i = 0; i < path.length; i++) {
      const [px, py] = path[i] as readonly [number, number];
      const d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < bestDist) {
        bestDist = d;
        bestPath = path;
        bestIndex = i;
      }
    }
  }
  if (bestPath === null || bestIndex < 0) return null;
  const path = bestPath;
  let lo = bestIndex;
  let acc = 0;
  while (lo > 0 && acc < 1) {
    const a = path[lo] as readonly [number, number];
    const b = path[lo - 1] as readonly [number, number];
    acc += Math.hypot(a[0] - b[0], a[1] - b[1]);
    lo--;
  }
  let hi = bestIndex;
  acc = 0;
  while (hi < path.length - 1 && acc < 1) {
    const a = path[hi] as readonly [number, number];
    const b = path[hi + 1] as readonly [number, number];
    acc += Math.hypot(a[0] - b[0], a[1] - b[1]);
    hi++;
  }
  const [ax, ay] = path[lo] as readonly [number, number];
  const [bx, by] = path[hi] as readonly [number, number];
  const len = Math.hypot(bx - ax, by - ay);
  if (len === 0) return null;
  return [(bx - ax) / len, (by - ay) / len];
}

function rayCells(arrow: Arrow, grid: Level["grid"]): Cell[] {
  const head = arrow.cells[arrow.cells.length - 1] as Cell;
  const [dx, dy] = arrow.dir;
  const out: Cell[] = [];
  let x = head[0] + dx;
  let y = head[1] + dy;
  while (x >= 0 && x < grid.cols && y >= 0 && y < grid.rows) {
    out.push([x, y]);
    x += dx;
    y += dy;
  }
  return out;
}

/** Store an 8-direction in the shipped Arrow type (see header). */
function asDir(dir: Dir8): Dir {
  return [dir[0], dir[1]] as unknown as Dir;
}

export interface StrokeDirStats {
  total: number;
  /** Arrows whose final dir differs from the generator's dir. */
  changed: number;
  /** Arrows whose final dir is diagonal. */
  diagonal: number;
  /** Arrows whose final dir equals the quantized stroke tangent. */
  alongStroke: number;
  /** Arrows reverted to their original dir to break a dependency cycle. */
  revertedForCycle: number;
  /** Arrows that kept their original dir because every candidate ray crossed their own body. */
  keptForSelfCross: number;
}

export interface StrokeDirResult {
  level: Level;
  stats: StrokeDirStats;
}

/**
 * Return a copy of `level` (same arrows, same cells — only dirs may
 * differ) with directions taken from the strokes' local tangents.
 * The result is solver-verified; in the (by-construction impossible)
 * case that no solvable assignment is found, the original level is
 * returned unchanged.
 */
export function assignStrokeDirections(
  level: Level,
  visualPaths: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
): StrokeDirResult {
  const grid = level.grid;
  const arrows: Arrow[] = level.arrows.map((a) => ({
    id: a.id,
    cells: a.cells.map((c) => [c[0], c[1]] as Cell),
    dir: a.dir,
  }));
  const original = new Map<number, Dir>(arrows.map((a) => [a.id, a.dir]));
  const stats: StrokeDirStats = {
    total: arrows.length,
    changed: 0,
    diagonal: 0,
    alongStroke: 0,
    revertedForCycle: 0,
    keptForSelfCross: 0,
  };

  const crossesOwn = (a: Arrow, dir: Dir8): boolean => {
    const own = new Set(a.cells.map(([x, y]) => cellKey(x, y)));
    return rayCells({ ...a, dir: asDir(dir) }, grid).some(([x, y]) =>
      own.has(cellKey(x, y)),
    );
  };

  for (const a of arrows) {
    const head = a.cells[a.cells.length - 1] as Cell;
    const tangent = strokeTangentAt(visualPaths, head[0] + 0.5, head[1] + 0.5);
    if (tangent === null) continue;
    const sector = Math.round(
      Math.atan2(tangent[1], tangent[0]) / (Math.PI / 4),
    );
    const candidates: Dir8[] = [0, -1, 1].map(
      (off) => DIR8_TABLE[(((sector + off) % 8) + 8) % 8] as Dir8,
    );
    let placed = false;
    for (const dir of candidates) {
      if (dir[0] === a.dir[0] && dir[1] === a.dir[1]) {
        placed = true;
        break;
      }
      if (!crossesOwn(a, dir)) {
        a.dir = asDir(dir);
        placed = true;
        break;
      }
    }
    if (!placed) stats.keptForSelfCross++;
  }

  // Dependency-cycle repair (see header, safeguard 2).
  for (let iter = 0; iter <= arrows.length; iter++) {
    const owner = new Map<string, number>();
    for (const a of arrows) {
      for (const [x, y] of a.cells) owner.set(cellKey(x, y), a.id);
    }
    const deps = new Map<number, Set<number>>();
    for (const a of arrows) {
      const set = new Set<number>();
      for (const [x, y] of rayCells(a, grid)) {
        const other = owner.get(cellKey(x, y));
        if (other !== undefined && other !== a.id) set.add(other);
      }
      deps.set(a.id, set);
    }
    const color = new Map<number, number>(arrows.map((a) => [a.id, 0]));
    let cycle: number[] | null = null;
    const visit = (u: number, stack: number[]): boolean => {
      color.set(u, 1);
      stack.push(u);
      for (const v of deps.get(u) ?? []) {
        if (color.get(v) === 1) {
          cycle = stack.slice(stack.indexOf(v));
          return true;
        }
        if (color.get(v) === 0 && visit(v, stack)) return true;
      }
      stack.pop();
      color.set(u, 2);
      return false;
    };
    let found = false;
    for (const a of arrows) {
      if (color.get(a.id) === 0 && visit(a.id, [])) {
        found = true;
        break;
      }
    }
    if (!found || cycle === null) break;
    const victim = (cycle as number[]).find((id) => {
      const a = arrows.find((x) => x.id === id) as Arrow;
      const orig = original.get(id) as Dir;
      return a.dir[0] !== orig[0] || a.dir[1] !== orig[1];
    });
    if (victim === undefined) break; // cycle among original dirs: impossible
    const arrow = arrows.find((x) => x.id === victim) as Arrow;
    arrow.dir = original.get(victim) as Dir;
    stats.revertedForCycle++;
  }

  const out: Level = {
    wordId: level.wordId,
    grid: level.grid,
    seed: level.seed,
    arrows,
    solution: [],
  };
  const solution = solve(out);
  if (solution === null) {
    return {
      level: { ...level, solution: level.solution },
      stats: { ...stats, changed: 0, diagonal: 0, alongStroke: 0 },
    };
  }
  out.solution = solution;

  for (const a of arrows) {
    const orig = original.get(a.id) as Dir;
    if (a.dir[0] !== orig[0] || a.dir[1] !== orig[1]) stats.changed++;
    if (isDiagonalDir(a.dir)) stats.diagonal++;
    const head = a.cells[a.cells.length - 1] as Cell;
    const tangent = strokeTangentAt(visualPaths, head[0] + 0.5, head[1] + 0.5);
    if (tangent !== null) {
      const q = quantize8Direction(tangent[0], tangent[1]);
      if (q[0] === a.dir[0] && q[1] === a.dir[1]) stats.alongStroke++;
    }
  }
  return { level: out, stats };
}
