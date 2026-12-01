import { cellKey, ray } from "./rules";
import { replay } from "./solver";
import type { Level } from "./types";

/**
 * Structural validation of a level, shared by tests, the level-building
 * script and (later) the game loader. Returns a list of human-readable
 * errors; an empty list means the level is valid. Never throws.
 * When `mask` is given (mask[row][col]), every arrow cell must be in it.
 */
export function validateLevel(level: Level, mask?: boolean[][]): string[] {
  const errors: string[] = [];
  const seen = new Map<string, number>();
  const ids = new Set<number>();

  for (const arrow of level.arrows) {
    if (ids.has(arrow.id)) errors.push(`duplicate arrow id ${arrow.id}`);
    ids.add(arrow.id);
    if (arrow.cells.length === 0) {
      errors.push(`arrow ${arrow.id} has no cells`);
      continue;
    }
    const own = new Set<string>();
    arrow.cells.forEach(([x, y], i) => {
      if (x < 0 || x >= level.grid.cols || y < 0 || y >= level.grid.rows) {
        errors.push(`arrow ${arrow.id} cell ${x},${y} is outside the grid`);
      }
      if (mask !== undefined && !(mask[y]?.[x] ?? false)) {
        errors.push(`arrow ${arrow.id} cell ${x},${y} is outside the mask`);
      }
      const key = cellKey(x, y);
      const other = seen.get(key);
      if (other !== undefined && other !== arrow.id) {
        errors.push(`cell ${key} is shared by arrows ${other} and ${arrow.id}`);
      }
      if (own.has(key)) {
        errors.push(`arrow ${arrow.id} intersects itself at ${key}`);
      }
      seen.set(key, arrow.id);
      own.add(key);
      if (i > 0) {
        const prev = arrow.cells[i - 1] as [number, number];
        if (Math.abs(x - prev[0]) + Math.abs(y - prev[1]) !== 1) {
          errors.push(
            `arrow ${arrow.id} step ${i} is not a single orthogonal step`,
          );
        }
      }
    });
    if (arrow.cells.length >= 2) {
      const last = arrow.cells[arrow.cells.length - 1] as [number, number];
      const prev = arrow.cells[arrow.cells.length - 2] as [number, number];
      if (
        arrow.dir[0] !== last[0] - prev[0] ||
        arrow.dir[1] !== last[1] - prev[1]
      ) {
        errors.push(`arrow ${arrow.id} dir does not match its last step`);
      }
    }
    for (const [x, y] of ray(arrow, level.grid)) {
      if (own.has(cellKey(x, y))) {
        errors.push(`arrow ${arrow.id} ray crosses its own body`);
        break;
      }
    }
  }

  if (level.arrows.length > 0 && !replay(level, level.solution)) {
    // replay also checks the order length matches the arrow count, so an
    // empty solution on a non-empty level is an error, not a pass.
    errors.push("solution does not clear the level");
  }
  return errors;
}
