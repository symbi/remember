import type { Arrow, Cell, Dir, Level } from "./types";

/** The four cardinal directions, in a fixed (deterministic) order. */
export const DIRS: readonly Dir[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export interface GridSpec {
  cols: number;
  rows: number;
  cell: number;
}

export function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

/** The head cell of an arrow is the last cell of its path. */
export function headCell(arrow: Arrow): Cell {
  const head = arrow.cells[arrow.cells.length - 1];
  if (head === undefined) throw new Error(`arrow ${arrow.id} has no cells`);
  return head;
}

/**
 * Cells the head would pass through when leaving the board: starting from
 * the cell just past the head, stepping along `arrow.dir` until the edge.
 */
export function ray(arrow: Arrow, grid: GridSpec): Cell[] {
  const [hx, hy] = headCell(arrow);
  const [dx, dy] = arrow.dir;
  const cells: Cell[] = [];
  let x = hx + dx;
  let y = hy + dy;
  while (x >= 0 && x < grid.cols && y >= 0 && y < grid.rows) {
    cells.push([x, y]);
    x += dx;
    y += dy;
  }
  return cells;
}

export interface GameState {
  grid: GridSpec;
  arrowsById: Map<number, Arrow>;
  /** Occupancy of cells by *alive* arrows only: "x,y" -> arrowId. */
  occupied: Map<string, number>;
  alive: Set<number>;
}

export function createState(level: Pick<Level, "grid" | "arrows">): GameState {
  const arrowsById = new Map<number, Arrow>();
  const occupied = new Map<string, number>();
  const alive = new Set<number>();
  for (const arrow of level.arrows) {
    arrowsById.set(arrow.id, arrow);
    alive.add(arrow.id);
    for (const [x, y] of arrow.cells) occupied.set(cellKey(x, y), arrow.id);
  }
  return { grid: level.grid, arrowsById, occupied, alive };
}

/**
 * Blocked = any cell on the arrow's exit ray is occupied by a *different*
 * alive arrow (DESIGN section 2: the ray only looks at arrows that have
 * not been cleared yet). Generated levels never contain an arrow whose ray
 * crosses its own body (the generator rejects those), so own cells are not
 * treated as blockers: the body moves with the head when it slides out.
 */
export function isBlocked(state: GameState, arrowId: number): boolean {
  const arrow = state.arrowsById.get(arrowId);
  if (arrow === undefined || !state.alive.has(arrowId)) return false;
  for (const [x, y] of ray(arrow, state.grid)) {
    const occupant = state.occupied.get(cellKey(x, y));
    if (occupant !== undefined && occupant !== arrowId) return true;
  }
  return false;
}

/**
 * Remove an arrow from the board. This does not check whether the arrow is
 * blocked; callers (solver / replay / game) check `isBlocked` first.
 * Returns true if the arrow was alive.
 */
export function clearArrow(state: GameState, arrowId: number): boolean {
  const arrow = state.arrowsById.get(arrowId);
  if (arrow === undefined || !state.alive.has(arrowId)) return false;
  state.alive.delete(arrowId);
  for (const [x, y] of arrow.cells) {
    if (state.occupied.get(cellKey(x, y)) === arrowId) {
      state.occupied.delete(cellKey(x, y));
    }
  }
  return true;
}

export function isSolved(state: GameState): boolean {
  return state.alive.size === 0;
}
